from datetime import date

from fastapi import FastAPI
from fastapi.testclient import TestClient

import routes_unos as modul
from auth_dependency import trenutni_profil


class KursorZabranjen:
    def execute(self, *args, **kwargs):
        raise AssertionError("Pregled unosa ne smije mijenjati bazu")


class LazniKursor:
    def __init__(self, jedan=None, svi=None):
        self.jedan = list(jedan or [])
        self.svi = list(svi or [])
        self.upiti = []
        self.rowcount = 1

    def execute(self, upit, parametri=None):
        self.upiti.append((upit, parametri))

    def fetchone(self):
        return self.jedan.pop(0) if self.jedan else None

    def fetchall(self):
        return self.svi.pop(0) if self.svi else []


class LaznaKonekcija:
    def __init__(self):
        self.commit_pozvan = False
        self.rollback_pozvan = False

    def commit(self):
        self.commit_pozvan = True

    def rollback(self):
        self.rollback_pozvan = True


def klijent_sa_rutama():
    app = FastAPI()
    app.include_router(modul.router)
    app.dependency_overrides[trenutni_profil] = lambda: 1
    return TestClient(app)


def test_pregled_unosa_vraca_podatke_bez_upisa(monkeypatch):
    app = FastAPI()
    app.include_router(modul.router)
    app.dependency_overrides[trenutni_profil] = lambda: 1
    monkeypatch.setattr(modul, "kursor", KursorZabranjen())
    klijent = TestClient(app)

    odgovor = klijent.post("/unos/pregled", json={
        "datum": "2026-11-15",
        "vrsta_dana": "radni",
        "unos": {
            "kilometar_pocetni": 1000,
            "kilometar_zavrsni": 1042,
            "cekanje": 2,
            "stranka": 3,
            "bonus": 0,
            "ture": [{"opis": "Centar", "iznos": 125.5}]
        }
    })

    assert odgovor.status_code == 200
    pregled = odgovor.json()["pregled"]
    assert pregled["datum"] == "2026-11-15"
    assert pregled["unos"]["kilometar"] == 42
    assert pregled["unos"]["kilometar_pocetni"] == 1000
    assert pregled["unos"]["kilometar_zavrsni"] == 1042
    assert "bonus" not in pregled["unos"]
    assert pregled["unos"]["ture"] == [{"opis": "Centar", "iznos": 125.5}]


def test_pregled_unosa_ne_prihvata_zavrsnu_kilometrazu_manju_od_pocetne():
    app = FastAPI()
    app.include_router(modul.router)
    app.dependency_overrides[trenutni_profil] = lambda: 1
    klijent = TestClient(app)

    odgovor = klijent.post("/unos/pregled", json={
        "datum": "2026-11-15",
        "vrsta_dana": "radni",
        "unos": {
            "kilometar_pocetni": 1042,
            "kilometar_zavrsni": 1000,
        },
    })

    assert odgovor.status_code == 422


def test_pocetak_voznje_se_cuva_kao_nacrt(monkeypatch):
    kursor = LazniKursor(jedan=[({"kilometar": 0.2},)])
    konekcija = LaznaKonekcija()
    monkeypatch.setattr(modul, "kursor", kursor)
    monkeypatch.setattr(modul, "konekcija", konekcija)

    odgovor = klijent_sa_rutama().post("/unos/pocetak", json={
        "datum": "2026-11-17",
        "kilometar_pocetni": 125000,
    })

    assert odgovor.status_code == 200
    assert konekcija.commit_pozvan
    podatak = kursor.upiti[1][1][2].adapted
    assert podatak == {
        "vrsta_dana": "radni",
        "unos": {"kilometar_pocetni": 125000},
    }


def test_pocetak_voznje_zahtijeva_konfiguraciju_kilometra(monkeypatch):
    kursor = LazniKursor(jedan=[({"cekanje": 1},)])
    konekcija = LaznaKonekcija()
    monkeypatch.setattr(modul, "kursor", kursor)
    monkeypatch.setattr(modul, "konekcija", konekcija)

    odgovor = klijent_sa_rutama().post("/unos/pocetak", json={
        "datum": "2026-11-17",
        "kilometar_pocetni": 125000,
    })

    assert odgovor.status_code == 422
    assert len(kursor.upiti) == 1
    assert konekcija.rollback_pozvan


def test_lista_nacrta_ne_prikazuje_zavrsene_unose(monkeypatch):
    kursor = LazniKursor(svi=[[
        (date(2026, 11, 17), {"unos": {"kilometar_pocetni": 0}}),
        (date(2026, 11, 16), {"unos": {"kilometar_pocetni": 10, "kilometar_zavrsni": 10}}),
        (date(2026, 11, 15), {"unos": {"kilometar": 20}}),
    ]])
    monkeypatch.setattr(modul, "kursor", kursor)

    odgovor = klijent_sa_rutama().get("/unosi_u_toku")

    assert odgovor.status_code == 200
    assert odgovor.json()["lista"] == [
        {"datum": "2026-11-17", "kilometar_pocetni": 0}
    ]


def test_nacrt_sa_praznim_zavrsnim_kilometrima_ostaje_nedovrsen(monkeypatch):
    kursor = LazniKursor(svi=[[
        (date(2026, 11, 17), {
            "unos": {"kilometar_pocetni": 125000, "kilometar_zavrsni": None}
        }),
    ]])
    monkeypatch.setattr(modul, "kursor", kursor)

    odgovor = klijent_sa_rutama().get("/unosi_u_toku")

    assert odgovor.status_code == 200
    assert odgovor.json()["lista"] == [
        {"datum": "2026-11-17", "kilometar_pocetni": 125000}
    ]


def test_vraca_zavrsne_kilometre_iz_najnovije_zavrsene_voznje(monkeypatch):
    kursor = LazniKursor(jedan=[("1567",)])
    monkeypatch.setattr(modul, "kursor", kursor)

    odgovor = klijent_sa_rutama().get(
        "/zadnji-zavrsni-kilometri?prije_datuma=2026-11-18"
    )

    assert odgovor.status_code == 200
    assert odgovor.json() == {"kilometar_zavrsni": 1567}
    upit, parametri = kursor.upiti[0]
    assert "datum < %s" in upit
    assert "kilometar_pocetni' IS NOT NULL" in upit
    assert "kilometar_zavrsni' IS NOT NULL" in upit
    assert parametri == (1, date(2026, 11, 18))


def test_nema_prijedloga_bez_ranijeg_zavrsenog_unosa(monkeypatch):
    monkeypatch.setattr(modul, "kursor", LazniKursor(jedan=[None]))

    odgovor = klijent_sa_rutama().get(
        "/zadnji-zavrsni-kilometri?prije_datuma=2026-11-18"
    )

    assert odgovor.status_code == 200
    assert odgovor.json() == {"kilometar_zavrsni": None}


def test_zavrsetak_voznje_dopunjava_postojeci_nacrt(monkeypatch):
    kursor = LazniKursor(jedan=[(
        {"vrsta_dana": "radni", "unos": {"kilometar_pocetni": 125000}},
    )])
    konekcija = LaznaKonekcija()
    monkeypatch.setattr(modul, "kursor", kursor)
    monkeypatch.setattr(modul, "konekcija", konekcija)

    odgovor = klijent_sa_rutama().put("/unos/2026-11-17/zavrsi", json={
        "datum": "2026-11-17",
        "vrsta_dana": "radni",
        "unos": {
            "kilometar_pocetni": 125000,
            "kilometar_zavrsni": 125240,
            "cekanje": 2,
        },
    })

    assert odgovor.status_code == 200
    assert konekcija.commit_pozvan
    assert kursor.upiti[1][1][0].adapted == {
        "vrsta_dana": "radni",
        "unos": {
            "kilometar": 240,
            "kilometar_pocetni": 125000,
            "kilometar_zavrsni": 125240,
            "cekanje": 2,
        },
    }


def test_zavrsetak_odbija_pocetno_stanje_koje_ne_odgovara_nacrtu(monkeypatch):
    kursor = LazniKursor(jedan=[(
        {"unos": {"kilometar_pocetni": 125000}},
    )])
    konekcija = LaznaKonekcija()
    monkeypatch.setattr(modul, "kursor", kursor)
    monkeypatch.setattr(modul, "konekcija", konekcija)

    odgovor = klijent_sa_rutama().put("/unos/2026-11-17/zavrsi", json={
        "datum": "2026-11-17",
        "vrsta_dana": "radni",
        "unos": {
            "kilometar_pocetni": 125001,
            "kilometar_zavrsni": 125240,
        },
    })

    assert odgovor.status_code == 409
    assert len(kursor.upiti) == 1
    assert konekcija.rollback_pozvan
