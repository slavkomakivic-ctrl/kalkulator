from datetime import date
from enum import Enum
from pydantic import BaseModel, Field, NonNegativeFloat, NonNegativeInt, PositiveFloat, field_validator, model_validator

class Korisnik(BaseModel):
    korisnicko_ime: str = Field(min_length=1, max_length=30)
    lozinka: str = Field(min_length=1, max_length=50)

class ProfilKorisnika(BaseModel):
    ime: str = Field(min_length=1, max_length=30)
    prezime: str = Field(min_length=1, max_length=30)

class Opcija(str, Enum):
    kilometar = "kilometar"
    dnevnica = "dnevnica"
    procenat = "procenat"
    fiks = "fiks"
    cekanje = "cekanje"
    stranka = "stranka"
    godisnji = "godisnji"
    bolovanje = "bolovanje"
    bonus = "bonus"

class Konfiguracija(BaseModel):
    cijene: dict[Opcija, PositiveFloat]
    vazi_od: date = Field(default_factory=date.today)

    @field_validator("cijene")
    @classmethod
    def postavi_nominalnu_cijenu_bonusa(cls, cijene: dict[Opcija, float]) -> dict[Opcija, float]:
        if Opcija.bonus in cijene:
            cijene = cijene.copy()
            cijene[Opcija.bonus] = 1.0
        return cijene

class VrstaDana(str, Enum):
    radni = "radni"
    godisnji = "godisnji"
    bolovanje = "bolovanje"

class Tura(BaseModel):
    iznos: NonNegativeFloat
    opis: str = Field(default="", max_length=100)

class Unos(BaseModel):
    kilometar: NonNegativeInt | None = None
    kilometar_pocetni: NonNegativeInt | None = None
    kilometar_zavrsni: NonNegativeInt | None = None
    ture: list[Tura] | None = None
    cekanje: NonNegativeInt | None = None
    stranka: NonNegativeInt | None = None
    bonus: NonNegativeInt | None = None

    @model_validator(mode="after")
    def provjeri_kilometre(self):
        pocetni = self.kilometar_pocetni
        zavrsni = self.kilometar_zavrsni
        if pocetni is None and zavrsni is None:
            return self
        if pocetni is None or zavrsni is None:
            raise ValueError("Početni i završni kilometri moraju biti uneseni zajedno.")
        if zavrsni < pocetni:
            raise ValueError("Završni kilometri ne mogu biti manji od početnih.")

        razlika = zavrsni - pocetni
        if self.kilometar is not None and self.kilometar != razlika:
            raise ValueError("Pređena razdaljina ne odgovara početnim i završnim kilometrima.")
        self.kilometar = razlika
        return self

    @field_validator("bonus")
    @classmethod
    def izostavi_nulti_bonus(cls, bonus: int | None) -> int | None:
        return None if bonus == 0 else bonus


class PocetakUnosa(BaseModel):
    datum: date = Field(default_factory=date.today)
    kilometar_pocetni: NonNegativeInt


def je_nacrt_unosa(podaci: dict) -> bool:
    unos = podaci.get("unos")
    return (
        isinstance(unos, dict)
        and unos.get("kilometar_pocetni") is not None
        and unos.get("kilometar_zavrsni") is None
    )


class Kalkulacija(BaseModel):
    datum: date = Field(default_factory=date.today)
    vrsta_dana: VrstaDana = VrstaDana.radni
    unos: Unos