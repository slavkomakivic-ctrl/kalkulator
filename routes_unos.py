from datetime import date
from fastapi import APIRouter, HTTPException, Depends
from psycopg2.errors import UniqueViolation
from psycopg2.extras import Json
from database import kursor, konekcija
from models import Kalkulacija, PocetakUnosa, je_nacrt_unosa
from auth_dependency import trenutni_profil

router = APIRouter()

def prikaz_liste_podataka(datum, profil_id):
    kursor.execute("""
        SELECT datum, podaci FROM kalkulacija
        WHERE profil_id = %s AND datum = %s
        ORDER BY datum ASC
        LIMIT 1
    """, (profil_id, datum))
    redovi = kursor.fetchall()
    if not redovi:
        raise HTTPException(status_code=404, detail="Nema unosa podataka za vas profil")
    lista_podataka = []
    for red in redovi:
        lista_podataka.append({"datum": red[0], "podaci": red[1]})
    return lista_podataka


@router.post("/unos/pocetak")
def zapocni_unos(pocetak: PocetakUnosa, profil_id: int = Depends(trenutni_profil)):
    try:
        kursor.execute("""
            SELECT cijene FROM konfiguracija
            WHERE profil_id = %s AND vazi_od <= %s
            ORDER BY vazi_od DESC
            LIMIT 1
        """, (profil_id, pocetak.datum))
        red = kursor.fetchone()
        if red is None or "kilometar" not in red[0]:
            raise HTTPException(
                status_code=422,
                detail="Za ovaj datum nema konfiguracije za obračun po kilometru.",
            )

        podaci = Json({
            "vrsta_dana": "radni",
            "unos": {"kilometar_pocetni": pocetak.kilometar_pocetni},
        })
        kursor.execute("""
            INSERT INTO kalkulacija (profil_id, datum, podaci)
            VALUES (%s, %s, %s)
        """, (profil_id, pocetak.datum, podaci))
        konekcija.commit()
        return {"poruka": f"Početni kilometri sačuvani za {pocetak.datum}."}
    except UniqueViolation:
        konekcija.rollback()
        raise HTTPException(
            status_code=409,
            detail="Za ovaj datum već postoji unos ili nedovršena vožnja.",
        )
    except HTTPException:
        konekcija.rollback()
        raise
    except Exception as e:
        konekcija.rollback()
        raise HTTPException(status_code=500, detail=f"Greska prilikom cuvanja pocetnih kilometara: {e}")


@router.get("/unosi_u_toku")
def unosi_u_toku(profil_id: int = Depends(trenutni_profil)):
    try:
        kursor.execute("""
            SELECT datum, podaci FROM kalkulacija
            WHERE profil_id = %s
            ORDER BY datum DESC
        """, (profil_id,))
        lista = [
            {
                "datum": datum,
                "kilometar_pocetni": podaci["unos"]["kilometar_pocetni"],
            }
            for datum, podaci in kursor.fetchall()
            if je_nacrt_unosa(podaci)
        ]
        return {"lista": lista}
    except Exception as e:
        konekcija.rollback()
        raise HTTPException(status_code=500, detail=f"Greska prilikom dohvata nedovrsenih unosa: {e}")


@router.get("/zadnji-zavrsni-kilometri")
def zadnji_zavrsni_kilometri(
    prije_datuma: date,
    profil_id: int = Depends(trenutni_profil),
):
    try:
        kursor.execute("""
            SELECT podaci->'unos'->>'kilometar_zavrsni'
            FROM kalkulacija
            WHERE profil_id = %s
              AND datum < %s
              AND podaci->'unos'->>'kilometar_pocetni' IS NOT NULL
              AND podaci->'unos'->>'kilometar_zavrsni' IS NOT NULL
            ORDER BY datum DESC
            LIMIT 1
        """, (profil_id, prije_datuma))
        red = kursor.fetchone()
        return {
            "kilometar_zavrsni": int(red[0]) if red is not None else None
        }
    except Exception as e:
        konekcija.rollback()
        raise HTTPException(status_code=500, detail=f"Greska prilikom dohvata zavrsnih kilometara: {e}")


@router.post("/unos")
def unos_podataka(kalk: Kalkulacija, profil_id: int = Depends(trenutni_profil)):
    try:
        podatak = Json(kalk.model_dump(mode="json", exclude={"datum"}, exclude_none=True))
        kursor.execute("""
            INSERT INTO kalkulacija (profil_id, datum, podaci) VALUES (%s, %s, %s)
        """, (profil_id, kalk.datum, podatak))
        konekcija.commit()
        return {"poruka": f"Podaci uneseni za datum: {kalk.datum}"}
    except UniqueViolation:
        konekcija.rollback()
        raise HTTPException(status_code=409, detail="Podaci za taj datum već postoje")
    except Exception as e:
        konekcija.rollback()
        raise HTTPException(status_code=500, detail=f"Greska prilikom unosa podataka: {e}")


@router.put("/unos/{datum}/zavrsi")
def zavrsi_unos(datum: date, kalk: Kalkulacija, profil_id: int = Depends(trenutni_profil)):
    if kalk.datum != datum:
        raise HTTPException(status_code=422, detail="Datum unosa mora odgovarati datumu iz URL-a.")
    if kalk.vrsta_dana.value != "radni":
        raise HTTPException(status_code=422, detail="Vožnja se može završiti samo kao radni dan.")
    if kalk.unos.kilometar_pocetni is None or kalk.unos.kilometar_zavrsni is None:
        raise HTTPException(status_code=422, detail="Početni i završni kilometri su obavezni za završetak vožnje.")

    try:
        kursor.execute("""
            SELECT podaci FROM kalkulacija
            WHERE profil_id = %s AND datum = %s
        """, (profil_id, datum))
        red = kursor.fetchone()
        if red is None:
            raise HTTPException(status_code=404, detail="Nedovršena vožnja nije pronađena.")
        if not je_nacrt_unosa(red[0]):
            raise HTTPException(status_code=409, detail="Vožnja više nije nedovršena.")

        sacuvani_pocetni = red[0]["unos"]["kilometar_pocetni"]
        if kalk.unos.kilometar_pocetni != sacuvani_pocetni:
            raise HTTPException(status_code=409, detail="Početni kilometri se ne podudaraju sa sačuvanim nacrtom.")

        podaci = Json(kalk.model_dump(mode="json", exclude={"datum"}, exclude_none=True))
        kursor.execute("""
            UPDATE kalkulacija
            SET podaci = %s
            WHERE profil_id = %s AND datum = %s
              AND podaci->'unos'->>'kilometar_pocetni' = %s
              AND podaci->'unos'->>'kilometar_zavrsni' IS NULL
        """, (podaci, profil_id, datum, str(sacuvani_pocetni)))
        if kursor.rowcount == 0:
            raise HTTPException(status_code=409, detail="Vožnja je već završena ili izmijenjena.")
        konekcija.commit()
        return {"poruka": f"Unos za datum {datum} je završen."}
    except HTTPException:
        konekcija.rollback()
        raise
    except Exception as e:
        konekcija.rollback()
        raise HTTPException(status_code=500, detail=f"Greska prilikom zavrsetka unosa: {e}")


@router.put("/unos/{datum}")
def azuriraj_unos(datum: date, kalk: Kalkulacija, profil_id: int = Depends(trenutni_profil)):
    if kalk.datum != datum:
        raise HTTPException(status_code=422, detail="Datum unosa mora odgovarati datumu iz URL-a.")

    try:
        kursor.execute("""
            SELECT podaci FROM kalkulacija
            WHERE profil_id = %s AND datum = %s
        """, (profil_id, datum))
        red = kursor.fetchone()
        if red is None:
            raise HTTPException(status_code=404, detail="Unos za taj datum nije pronađen.")
        if je_nacrt_unosa(red[0]):
            raise HTTPException(status_code=409, detail="Nedovršena vožnja mora biti završena prije izmjene.")

        podatak = Json(kalk.model_dump(mode="json", exclude={"datum"}, exclude_none=True))
        kursor.execute("""
            UPDATE kalkulacija
            SET podaci = %s
            WHERE profil_id = %s AND datum = %s
              AND (
                podaci->'unos'->>'kilometar_pocetni' IS NULL
                OR podaci->'unos'->>'kilometar_zavrsni' IS NOT NULL
              )
        """, (podatak, profil_id, datum))
        if kursor.rowcount == 0:
            raise HTTPException(status_code=409, detail="Nedovršena vožnja mora biti završena prije izmjene.")
        konekcija.commit()
        return {"poruka": f"Podaci ažurirani za datum: {datum}"}
    except HTTPException:
        konekcija.rollback()
        raise
    except Exception as e:
        konekcija.rollback()
        raise HTTPException(status_code=500, detail=f"Greska prilikom ažuriranja podataka: {e}")

@router.delete("/unos/{datum}")
def obrisi_unos(datum: date, profil_id: int = Depends(trenutni_profil)):
    try:
        kursor.execute("""
            DELETE FROM kalkulacija
            WHERE profil_id = %s AND datum = %s
        """, (profil_id, datum))
        if kursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Unos za taj datum nije pronađen.")
        konekcija.commit()
        return {"poruka": f"Podaci obrisani za datum: {datum}"}
    except HTTPException:
        konekcija.rollback()
        raise
    except Exception as e:
        konekcija.rollback()
        raise HTTPException(status_code=500, detail=f"Greska prilikom brisanja podataka: {e}")

@router.post("/unos/pregled")
def pregled_podataka(kalk: Kalkulacija, profil_id: int = Depends(trenutni_profil)):
    return {
        "poruka": f"Pregled podataka za datum: {kalk.datum}",
        "pregled": kalk.model_dump(mode="json", exclude_none=True, exclude_unset=True)
    }

@router.get("/prikaz_unesenih_podataka/{datum}")
def uneseni_podaci(datum: date, profil_id: int = Depends(trenutni_profil)):
    try:
        lista_podataka = prikaz_liste_podataka(datum, profil_id)
        return {"lista": lista_podataka}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Greska prilikom pripreme podataka: {e}")