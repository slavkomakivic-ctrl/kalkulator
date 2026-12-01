import {
    formatirajIznos,
    prikaziPregledPerioda,
    ucitajObracunZaPeriod,
    ucitajNacrteUnosa
} from "./period.js?v=14";

const sekcijaPerioda = document.getElementById("sekcija-obracun-perioda");
const sekcijaUnosa = document.getElementById("sekcija-unos");
const formaUnosa = document.getElementById("forma-unos");
const poljeDatuma = document.getElementById("datum-unosa");
const radioVrsteDana = formaUnosa.querySelectorAll('input[name="vrsta-dana"]');
const poljeRadnogDana = document.getElementById("stavke-radnog-dana");
const poljeOpcija = formaUnosa.querySelectorAll("[data-unos-opcija]");
const porukaKonfiguracije = document.getElementById("poruka-unosa-konfiguracije");
const porukaUnosa = document.getElementById("poruka-unosa");
const dugmePregled = document.getElementById("dugme-pregled-unosa");
const dijalogPregleda = document.getElementById("dijalog-pregled-unosa");
const sadrzajPregleda = document.getElementById("sadrzaj-pregleda-unosa");
const porukaPotvrde = document.getElementById("poruka-potvrde-unosa");
const dugmePotvrdi = document.getElementById("dugme-potvrdi-unos");
const dugmeSacuvajPocetak = document.getElementById("dugme-sacuvaj-pocetak");
const listaTura = document.getElementById("lista-tura");

let konfiguracije = [];
let konfiguracijaZaDatum = null;
let unosNaPotvrdi = null;
let datumUnosaZaIzmjenu = null;
let datumNacrtaZaZavrsetak = null;
let pocetniKilometriRucnoUneseni = false;
let redniBrojZahtjevaKilometara = 0;

function danasnjiDatum() {
    const danas = new Date();
    const godina = danas.getFullYear();
    const mjesec = String(danas.getMonth() + 1).padStart(2, "0");
    const dan = String(danas.getDate()).padStart(2, "0");
    return `${godina}-${mjesec}-${dan}`;
}

function azurirajRazlikuKilometara() {
    const pocetni = document.getElementById("kilometri-pocetni");
    const zavrsni = document.getElementById("kilometri-zavrsni");
    const razlika = document.getElementById("razlika-kilometara");
    const pocetniBroj = pocetni.valueAsNumber;
    const zavrsniBroj = zavrsni.valueAsNumber;

    razlika.value = Number.isFinite(pocetniBroj) && Number.isFinite(zavrsniBroj)
        ? String(Math.max(0, zavrsniBroj - pocetniBroj))
        : "0";
    zavrsni.min = Number.isFinite(pocetniBroj) ? String(pocetniBroj) : "0";
}

function azurirajPoljeOpcije(opcija) {
    const checkbox = formaUnosa.querySelector(`[data-opcija-ukljuci="${opcija}"]`);
    const unos = formaUnosa.querySelector(`[data-vrijednost-opcije="${opcija}"]`);
    const kontejner = formaUnosa.querySelector(`[data-unos-opcija="${opcija}"] [data-vrijednost-container]`);
    const ukljuceno = checkbox.checked;
    kontejner.hidden = !ukljuceno;
    unos.disabled = !ukljuceno;
    unos.required = ukljuceno;

    if (!ukljuceno) {
        unos.value = "";
    }
}

function napraviTuru(redniBroj) {
    const red = document.createElement("div");
    red.dataset.tura = "";

    const labelaNaziva = document.createElement("label");
    labelaNaziva.textContent = `Naziv ture ${redniBroj} (opcionalno)`;
    const naziv = document.createElement("input");
    naziv.type = "text";
    naziv.maxLength = 100;
    naziv.dataset.turaOpis = "";
    labelaNaziva.append(naziv);

    const labelaIznosa = document.createElement("label");
    labelaIznosa.textContent = `Iznos ture ${redniBroj} (EUR)`;
    const iznos = document.createElement("input");
    iznos.type = "number";
    iznos.min = "0";
    iznos.step = "any";
    iznos.required = false;
    iznos.dataset.turaIznos = "";
    labelaIznosa.append(iznos);

    const obrisi = document.createElement("button");
    obrisi.type = "button";
    obrisi.textContent = "Obriši turu";
    obrisi.addEventListener("click", () => {
        if (listaTura.children.length > 1) {
            red.remove();
            osvjeziTure();
        }
    });

    red.append(labelaNaziva, labelaIznosa, obrisi);
    return red;
}

function osvjeziTure() {
    const ture = Array.from(listaTura.querySelectorAll("[data-tura]"));
    ture.forEach((tura, index) => {
        const [labelaNaziva, labelaIznosa] = tura.querySelectorAll("label");
        labelaNaziva.firstChild.textContent = `Naziv ture ${index + 1} (opcionalno)`;
        labelaIznosa.firstChild.textContent = `Iznos ture ${index + 1} (EUR)`;
        tura.querySelector("button").disabled = ture.length === 1;
    });
}

function resetujTure() {
    listaTura.replaceChildren(napraviTuru(1));
    osvjeziTure();
}

function postaviVrstuDana() {
    const odabranaVrsta = formaUnosa.querySelector('input[name="vrsta-dana"]:checked').value;
    poljeRadnogDana.hidden = odabranaVrsta !== "radni";
    dugmeSacuvajPocetak.hidden = Boolean(
        datumUnosaZaIzmjenu ||
        odabranaVrsta !== "radni" ||
        !konfiguracijaZaDatum ||
        !Object.hasOwn(konfiguracijaZaDatum.cijene, "kilometar")
    );
}

function sakrijOpcijeBezKonfiguracije() {
    poljeRadnogDana.hidden = true;
    for (const vrsta of ["godisnji", "bolovanje"]) {
        const radio = formaUnosa.querySelector(`input[name="vrsta-dana"][value="${vrsta}"]`);
        radio.disabled = true;
        radio.closest("[data-vrsta-dana]").hidden = true;
    }
    formaUnosa.querySelector('input[name="vrsta-dana"][value="radni"]').checked = true;

    for (const wrapper of poljeOpcija) {
        wrapper.hidden = true;
        for (const kontrola of wrapper.querySelectorAll("input")) {
            kontrola.disabled = true;
            kontrola.required = false;
            if (kontrola.type === "checkbox") {
                kontrola.checked = false;
            } else {
                kontrola.value = "";
            }
        }
    }
}

function odaberiKonfiguracijuZaDatum() {
    const datum = poljeDatuma.value;
    konfiguracijaZaDatum = konfiguracije
        .filter((konfiguracija) => String(konfiguracija.vazi_od).slice(0, 10) <= datum)
        .sort((a, b) => String(b.vazi_od).localeCompare(String(a.vazi_od)))[0] || null;

    if (!konfiguracijaZaDatum) {
        porukaKonfiguracije.textContent = "Za ovaj datum ne postoji važeća konfiguracija cijena.";
        dugmeSacuvajPocetak.hidden = true;
        sakrijOpcijeBezKonfiguracije();
        document.getElementById("izbor-vrste-dana").disabled = true;
        document.getElementById("dugme-pregled-unosa").disabled = true;
        return;
    }

    porukaKonfiguracije.textContent = "";
    document.getElementById("izbor-vrste-dana").disabled = false;
    document.getElementById("dugme-pregled-unosa").disabled = false;

    for (const wrapper of poljeOpcija) {
        const opcija = wrapper.dataset.unosOpcija;
        const dostupna = Object.hasOwn(konfiguracijaZaDatum.cijene, opcija);
        wrapper.hidden = !dostupna;

        if (opcija === "kilometar") {
            const pocetni = document.getElementById("kilometri-pocetni");
            const zavrsni = document.getElementById("kilometri-zavrsni");
            pocetni.required = dostupna;
            zavrsni.required = dostupna;
            pocetni.disabled = !dostupna;
            zavrsni.disabled = !dostupna;
            continue;
        }

        if (opcija === "procenat") {
            for (const unos of wrapper.querySelectorAll("input")) {
                unos.disabled = !dostupna;
                unos.required = dostupna && unos.hasAttribute("data-tura-iznos");
            }
            if (dostupna && listaTura.children.length === 0) {
                resetujTure();
            }
            continue;
        }

        const checkbox = wrapper.querySelector(`[data-opcija-ukljuci="${opcija}"]`);
        const unos = wrapper.querySelector(`[data-vrijednost-opcije="${opcija}"]`);
        wrapper.querySelector("[data-vrijednost-container]").hidden = true;
        checkbox.checked = false;
        checkbox.disabled = !dostupna;
        unos.value = "";
        unos.disabled = true;
        unos.required = false;
    }

    for (const vrsta of ["godisnji", "bolovanje"]) {
        const radio = formaUnosa.querySelector(`input[name="vrsta-dana"][value="${vrsta}"]`);
        const cijena = konfiguracijaZaDatum.cijene[vrsta];
        const dostupna = Object.hasOwn(konfiguracijaZaDatum.cijene, vrsta)
            && Number.isFinite(Number(cijena))
            && Number(cijena) > 0;
        radio.closest("[data-vrsta-dana]").hidden = !dostupna;
        radio.disabled = !dostupna;
        if (radio.disabled && radio.checked) {
            formaUnosa.querySelector('input[name="vrsta-dana"][value="radni"]').checked = true;
        }
    }

    postaviVrstuDana();
    azurirajRazlikuKilometara();
}

async function ucitajPredlozenePocetneKilometre() {
    const pocetni = document.getElementById("kilometri-pocetni");
    const poruka = document.getElementById("poruka-pocetnih-kilometara");
    const redniBrojZahtjeva = ++redniBrojZahtjevaKilometara;

    poruka.textContent = "";
    if (
        datumUnosaZaIzmjenu ||
        !konfiguracijaZaDatum ||
        !Object.hasOwn(konfiguracijaZaDatum.cijene, "kilometar")
    ) {
        return;
    }

    const token = localStorage.getItem("token");
    if (!token) {
        poruka.textContent = "Prijavite se ponovo da biste učitali prethodnu kilometražu.";
        return;
    }

    try {
        const parametri = new URLSearchParams({ prije_datuma: poljeDatuma.value });
        const odgovor = await fetch(`/zadnji-zavrsni-kilometri?${parametri}`, {
            headers: { "Authorization": `Bearer ${token}` }
        });
        const rezultat = await odgovor.json().catch(() => ({}));
        if (!odgovor.ok) {
            throw new Error(rezultat.detail || "Prethodna kilometraža nije učitana.");
        }
        if (
            rezultat.kilometar_zavrsni !== null &&
            !Number.isInteger(Number(rezultat.kilometar_zavrsni))
        ) {
            throw new Error("Server nije vratio ispravnu završnu kilometražu.");
        }
        if (redniBrojZahtjeva !== redniBrojZahtjevaKilometara || pocetniKilometriRucnoUneseni) {
            return;
        }

        if (rezultat.kilometar_zavrsni === null) {
            pocetni.value = "";
            poruka.textContent = "Nema ranijeg završnog očitanja; unesite početne kilometre ručno.";
        } else {
            pocetni.value = String(Number(rezultat.kilometar_zavrsni));
            poruka.textContent =
                `Predloženo prethodno završno stanje: ${Number(rezultat.kilometar_zavrsni).toLocaleString("sr-RS")} km.`;
        }
        azurirajRazlikuKilometara();
    } catch (greska) {
        if (redniBrojZahtjeva === redniBrojZahtjevaKilometara) {
            poruka.textContent =
                `Greška pri učitavanju prethodnih kilometara: ${greska.message || "pokušajte ponovo."}`;
        }
    }
}

async function ucitajKonfiguracije() {
    const token = localStorage.getItem("token");
    if (!token) {
        throw new Error("Prijavite se ponovo.");
    }

    const odgovor = await fetch("/konfiguracije", {
        headers: { "Authorization": `Bearer ${token}` }
    });
    const rezultat = await odgovor.json().catch(() => ({}));

    if (!odgovor.ok) {
        throw new Error(rezultat.detail || "Nije moguće učitati konfiguracije.");
    }

    if (!Array.isArray(rezultat.konfiguracije)) {
        throw new Error("Server nije vratio ispravnu listu konfiguracija.");
    }

    konfiguracije = rezultat.konfiguracije;
}

function prikaziPar(parent, naziv, vrijednost, novcaniIznos = false) {
    const stavka = document.createElement("p");
    const labela = document.createElement("strong");
    labela.textContent = `${naziv}: `;
    const tekstVrijednosti = novcaniIznos ? formatirajIznos(vrijednost) : String(vrijednost);
    stavka.append(labela, document.createTextNode(tekstVrijednosti));
    parent.append(stavka);
}

function prikaziPregled(pregled, kilometri) {
    sadrzajPregleda.replaceChildren();
    prikaziPar(sadrzajPregleda, "Datum", pregled.datum);
    document.getElementById("naslov-pregleda-unosa").textContent = datumNacrtaZaZavrsetak
        ? "Provjerite završetak vožnje"
        : datumUnosaZaIzmjenu ? "Provjerite izmjenu unosa" : "Provjerite unete podatke";
    dugmePotvrdi.textContent = datumNacrtaZaZavrsetak
        ? "Završi unos"
        : datumUnosaZaIzmjenu ? "Sačuvaj izmjenu" : "Potvrdi unos";

    const naziviDana = {
        radni: "Radni dan",
        godisnji: "Godišnji",
        bolovanje: "Bolovanje"
    };
    prikaziPar(sadrzajPregleda, "Vrsta dana", naziviDana[pregled.vrsta_dana] || pregled.vrsta_dana);

    if (pregled.vrsta_dana !== "radni") {
        return;
    }

    const podaci = pregled.unos || {};
    if (kilometri) {
        prikaziPar(sadrzajPregleda, "Početni kilometri", kilometri.pocetni);
        prikaziPar(sadrzajPregleda, "Završni kilometri", kilometri.zavrsni);
        prikaziPar(sadrzajPregleda, "Pređena razdaljina", podaci.kilometar);
    }
    for (const [opcija, naziv] of [
        ["cekanje", "Sati čekanja"],
        ["stranka", "Broj stranaka"],
        ["bonus", "Dodaci"]
    ]) {
        if (Object.hasOwn(podaci, opcija)) {
            prikaziPar(sadrzajPregleda, naziv, podaci[opcija]);
        }
    }
    if (Array.isArray(podaci.ture)) {
        podaci.ture.forEach((tura, index) => {
            const naziv = tura.opis ? `${index + 1}. tura (${tura.opis})` : `${index + 1}. tura`;
            prikaziPar(sadrzajPregleda, naziv, tura.iznos, true);
        });
    }
}

function napraviPodatkeZaSlanje() {
    const datum = poljeDatuma.value;
    const vrstaDana = formaUnosa.querySelector('input[name="vrsta-dana"]:checked').value;
    const podaci = { datum, vrsta_dana: vrstaDana, unos: {} };

    if (vrstaDana !== "radni") {
        return { podaci, kilometri: null };
    }

    const kilometriWrapper = formaUnosa.querySelector('[data-unos-opcija="kilometar"]');
    let kilometri = null;
    if (!kilometriWrapper.hidden) {
        const pocetni = document.getElementById("kilometri-pocetni").valueAsNumber;
        const zavrsni = document.getElementById("kilometri-zavrsni").valueAsNumber;
        if (!Number.isInteger(pocetni) || !Number.isInteger(zavrsni) || zavrsni < pocetni) {
            throw new Error("Završni kilometri moraju biti veći ili jednaki početnim.");
        }
        podaci.unos.kilometar = zavrsni - pocetni;
        podaci.unos.kilometar_pocetni = pocetni;
        podaci.unos.kilometar_zavrsni = zavrsni;
        kilometri = { pocetni, zavrsni };
    }

    for (const opcija of ["cekanje", "stranka", "bonus"]) {
        const wrapper = formaUnosa.querySelector(`[data-unos-opcija="${opcija}"]`);
        if (wrapper.hidden) {
            continue;
        }
        const checkbox = wrapper.querySelector(`[data-opcija-ukljuci="${opcija}"]`);
        if (checkbox.checked) {
            const vrijednost = wrapper.querySelector(`[data-vrijednost-opcije="${opcija}"]`).valueAsNumber;
            if (opcija !== "bonus" || vrijednost > 0) {
                podaci.unos[opcija] = vrijednost;
            }
        }
    }

    const procenatWrapper = formaUnosa.querySelector('[data-unos-opcija="procenat"]');
    if (!procenatWrapper.hidden) {
        const ture = Array.from(listaTura.querySelectorAll("[data-tura]")).map((red) => ({
            opis: red.querySelector("[data-tura-opis]").value.trim(),
            iznos: red.querySelector("[data-tura-iznos]").valueAsNumber
        }));
        if (ture.length === 0 || ture.some((tura) => !Number.isFinite(tura.iznos) || tura.iznos < 0)) {
            throw new Error("Unesite iznos za najmanje jednu turu.");
        }
        podaci.unos.ture = ture;
    }

    return { podaci, kilometri };
}

async function posaljiZaPregled(podaci, kilometri) {
    const token = localStorage.getItem("token");
    if (!token) {
        throw new Error("Prijavite se ponovo.");
    }

    const odgovor = await fetch("/unos/pregled", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(podaci)
    });
    const rezultat = await odgovor.json().catch(() => ({}));

    if (!odgovor.ok) {
        throw new Error(rezultat.detail || "Pregled unosa nije uspio.");
    }
    if (!rezultat.pregled) {
        throw new Error("Server nije vratio podatke za pregled.");
    }

    unosNaPotvrdi = rezultat.pregled;
    prikaziPregled(unosNaPotvrdi, kilometri);
    porukaPotvrde.textContent = "";
    dugmePotvrdi.disabled = false;
    if (!dijalogPregleda.open) {
        dijalogPregleda.showModal();
    }
}

async function sacuvajPocetakVoznje() {
    const pocetni = document.getElementById("kilometri-pocetni");
    if (
        !konfiguracijaZaDatum ||
        !Object.hasOwn(konfiguracijaZaDatum.cijene, "kilometar") ||
        formaUnosa.querySelector('input[name="vrsta-dana"]:checked').value !== "radni"
    ) {
        porukaUnosa.textContent = "Početak vožnje nije dostupan za odabranu konfiguraciju.";
        return;
    }
    if (!poljeDatuma.reportValidity() || !pocetni.reportValidity()) {
        return;
    }

    const token = localStorage.getItem("token");
    if (!token) {
        porukaUnosa.textContent = "Prijavite se ponovo.";
        return;
    }

    dugmeSacuvajPocetak.disabled = true;
    porukaUnosa.textContent = "Čuvam početno stanje...";
    try {
        const odgovor = await fetch("/unos/pocetak", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify({
                datum: poljeDatuma.value,
                kilometar_pocetni: pocetni.valueAsNumber
            })
        });
        const rezultat = await odgovor.json().catch(() => ({}));
        if (!odgovor.ok) {
            throw new Error(rezultat.detail || "Početno stanje nije sačuvano.");
        }

        datumUnosaZaIzmjenu = null;
        datumNacrtaZaZavrsetak = null;
        pocetni.readOnly = false;
        poljeDatuma.disabled = false;
        sekcijaUnosa.hidden = true;
        prikaziPregledPerioda();
        try {
            await ucitajNacrteUnosa();
        } catch (greska) {
            document.getElementById("sekcija-nacrta-voznje").hidden = false;
            document.getElementById("poruka-nacrta-voznje").textContent =
                `Greška: ${greska.message || "Nedovršene vožnje nisu učitane."}`;
        }
        document.getElementById("poruka-perioda").textContent = rezultat.poruka || "Početno stanje je sačuvano.";
    } catch (greska) {
        porukaUnosa.textContent = `Greška: ${greska.message || "Početno stanje nije sačuvano."}`;
    } finally {
        dugmeSacuvajPocetak.disabled = false;
    }
}

async function sacuvajUnos() {
    if (!unosNaPotvrdi) {
        porukaPotvrde.textContent = "Nema podataka za čuvanje.";
        return;
    }
    const token = localStorage.getItem("token");
    if (!token) {
        porukaPotvrde.textContent = "Prijavite se ponovo.";
        return;
    }

    porukaPotvrde.textContent = "Čuvam unos...";
    dugmePotvrdi.disabled = true;
    try {
        const putanja = datumNacrtaZaZavrsetak
            ? `/unos/${encodeURIComponent(datumNacrtaZaZavrsetak)}/zavrsi`
            : datumUnosaZaIzmjenu
                ? `/unos/${encodeURIComponent(datumUnosaZaIzmjenu)}`
            : "/unos";
        const odgovor = await fetch(putanja, {
            method: datumNacrtaZaZavrsetak || datumUnosaZaIzmjenu ? "PUT" : "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify(unosNaPotvrdi)
        });
        const rezultat = await odgovor.json().catch(() => ({}));

        if (!odgovor.ok) {
            porukaPotvrde.textContent = `Greška: ${rezultat.detail || "Unos nije sačuvan."}`;
            return;
        }

        const datum = unosNaPotvrdi.datum;
        dijalogPregleda.close();
        unosNaPotvrdi = null;
        datumUnosaZaIzmjenu = null;
        datumNacrtaZaZavrsetak = null;
        document.getElementById("kilometri-pocetni").readOnly = false;
        poljeDatuma.disabled = false;
        document.getElementById("napomena-kilometara-izmjena").hidden = true;
        document.getElementById("datum-od").value = datum;
        document.getElementById("datum-do").value = datum;
        document.querySelectorAll(".dugme-period").forEach((dugme) => dugme.classList.remove("aktivan"));
        prikaziPregledPerioda();
        try {
            await ucitajNacrteUnosa();
        } catch (greska) {
            document.getElementById("sekcija-nacrta-voznje").hidden = false;
            document.getElementById("poruka-nacrta-voznje").textContent =
                `Greška: ${greska.message || "Nedovršene vožnje nisu učitane."}`;
        }
        const prikazUspio = await ucitajObracunZaPeriod(datum, datum);
        if (!prikazUspio) {
            document.getElementById("poruka-perioda").textContent =
                "Unos je sačuvan, ali prikaz obračuna nije uspio. Pokušajte ponovo.";
        }
    } catch (greska) {
        porukaPotvrde.textContent = `Greška: ${greska.message || "Greška u komunikaciji sa serverom."}`;
    } finally {
        dugmePotvrdi.disabled = false;
    }
}

async function otvoriFormuUnosa() {
    datumUnosaZaIzmjenu = null;
    datumNacrtaZaZavrsetak = null;
    pocetniKilometriRucnoUneseni = false;
    sekcijaPerioda.hidden = true;
    sekcijaUnosa.hidden = false;
    sekcijaUnosa.querySelector("h1").textContent = "Unos novog podatka";
    formaUnosa.reset();
    document.getElementById("kilometri-pocetni").readOnly = false;
    poljeDatuma.disabled = false;
    poljeDatuma.value = danasnjiDatum();
    resetujTure();
    postaviVrstuDana();
    document.getElementById("napomena-kilometara-izmjena").hidden = true;
    document.getElementById("dugme-pregled-unosa").textContent = "OK";
    document.getElementById("dugme-pregled-unosa").disabled = true;
    porukaUnosa.textContent = "";
    try {
        await ucitajKonfiguracije();
        odaberiKonfiguracijuZaDatum();
        await ucitajPredlozenePocetneKilometre();
        poljeDatuma.focus();
    } catch (greska) {
        konfiguracije = [];
        konfiguracijaZaDatum = null;
        sakrijOpcijeBezKonfiguracije();
        porukaKonfiguracije.textContent = `Greška: ${greska.message || "Konfiguracije nisu učitane."}`;
        document.getElementById("izbor-vrste-dana").disabled = true;
    }
}

async function otvoriFormuZaIzmjenu(datum, nacrt = false) {
    sekcijaPerioda.hidden = true;
    sekcijaUnosa.hidden = false;
    sekcijaUnosa.querySelector("h1").textContent = nacrt ? "Završi unos vožnje" : "Izmjena unosa";
    datumUnosaZaIzmjenu = datum;
    datumNacrtaZaZavrsetak = nacrt ? datum : null;
    pocetniKilometriRucnoUneseni = false;
    formaUnosa.reset();
    document.getElementById("kilometri-pocetni").readOnly = false;
    poljeDatuma.value = datum;
    poljeDatuma.disabled = true;
    resetujTure();
    document.getElementById("napomena-kilometara-izmjena").hidden = true;
    document.getElementById("dugme-pregled-unosa").textContent =
        nacrt ? "Pregled završetka" : "Pregled izmjene";
    document.getElementById("dugme-pregled-unosa").disabled = true;
    porukaUnosa.textContent = "";

    try {
        await ucitajKonfiguracije();
        odaberiKonfiguracijuZaDatum();
        if (!konfiguracijaZaDatum) {
            return;
        }

        const token = localStorage.getItem("token");
        const odgovor = await fetch(`/prikaz_unesenih_podataka/${encodeURIComponent(datum)}`, {
            headers: { "Authorization": `Bearer ${token}` }
        });
        const rezultat = await odgovor.json().catch(() => ({}));
        if (!odgovor.ok) {
            throw new Error(rezultat.detail || "Postojeći unos nije učitan.");
        }
        if (!Array.isArray(rezultat.lista) || rezultat.lista.length !== 1) {
            throw new Error("Server nije vratio ispravan unos za izabrani datum.");
        }

        popuniFormuZaIzmjenu(rezultat.lista[0].podaci);
        if (nacrt) {
            document.getElementById("kilometri-pocetni").readOnly = true;
            document.getElementById("kilometri-zavrsni").focus();
        }
        document.getElementById("dugme-pregled-unosa").disabled = false;
        if (!nacrt) {
            document.getElementById("dugme-pregled-unosa").focus();
        }
    } catch (greska) {
        document.getElementById("dugme-pregled-unosa").disabled = true;
        porukaUnosa.textContent = `Greška: ${greska.message || "Unos nije učitan."}`;
    }
}

function popuniFormuZaIzmjenu(podaci) {
    if (!podaci || !["radni", "godisnji", "bolovanje"].includes(podaci.vrsta_dana)) {
        throw new Error("Sačuvani unos ima neispravnu vrstu dana.");
    }

    formaUnosa.querySelector(`input[name="vrsta-dana"][value="${podaci.vrsta_dana}"]`).checked = true;
    postaviVrstuDana();
    if (podaci.vrsta_dana !== "radni") {
        return;
    }

    const unos = podaci.unos || {};
    for (const opcija of ["cekanje", "stranka", "bonus"]) {
        if (!Object.hasOwn(unos, opcija) || Number(unos[opcija]) <= 0) {
            continue;
        }
        const checkbox = formaUnosa.querySelector(`[data-opcija-ukljuci="${opcija}"]`);
        if (checkbox.disabled) {
            throw new Error(`Opcija "${opcija}" nije dostupna u konfiguraciji za ovaj datum.`);
        }
        checkbox.checked = true;
        azurirajPoljeOpcije(opcija);
        formaUnosa.querySelector(`[data-vrijednost-opcije="${opcija}"]`).value = unos[opcija];
    }

    if (
        Object.hasOwn(unos, "kilometar") ||
        Object.hasOwn(unos, "kilometar_pocetni") ||
        Object.hasOwn(unos, "kilometar_zavrsni")
    ) {
        if (formaUnosa.querySelector('[data-unos-opcija="kilometar"]').hidden) {
            throw new Error("Kilometraža nije dostupna u konfiguraciji za ovaj datum.");
        }
        const pocetni = unos.kilometar_pocetni;
        const zavrsni = unos.kilometar_zavrsni;
        if (Number.isInteger(pocetni) && Number.isInteger(zavrsni) && zavrsni >= pocetni) {
            document.getElementById("kilometri-pocetni").value = String(pocetni);
            document.getElementById("kilometri-zavrsni").value = String(zavrsni);
        } else if (Number.isInteger(pocetni) && zavrsni === undefined) {
            document.getElementById("kilometri-pocetni").value = String(pocetni);
        } else if (pocetni === undefined && zavrsni === undefined && Object.hasOwn(unos, "kilometar")) {
            document.getElementById("napomena-kilometara-izmjena").hidden = false;
        } else {
            throw new Error("Sačuvani unos ima neispravne početne ili završne kilometre.");
        }
        azurirajRazlikuKilometara();
    }

    if (Array.isArray(unos.ture) && formaUnosa.querySelector('[data-unos-opcija="procenat"]').hidden) {
        throw new Error("Ture nisu dostupne u konfiguraciji za ovaj datum.");
    }
    if (Array.isArray(unos.ture)) {
        listaTura.replaceChildren();
        unos.ture.forEach((tura, index) => {
            const red = napraviTuru(index + 1);
            red.querySelector("[data-tura-opis]").value = tura.opis || "";
            red.querySelector("[data-tura-iznos]").value = String(tura.iznos);
            listaTura.append(red);
        });
        osvjeziTure();
    }
}

document.getElementById("dugme-novi-unos").addEventListener("click", otvoriFormuUnosa);
document.addEventListener("izmijeni-dnevni-unos", (dogadjaj) => {
    otvoriFormuZaIzmjenu(dogadjaj.detail.datum);
});
document.addEventListener("zavrsi-nacrt-voznje", (dogadjaj) => {
    otvoriFormuZaIzmjenu(dogadjaj.detail.datum, true);
});

document.getElementById("dugme-odustani-unosa").addEventListener("click", () => {
    if (dijalogPregleda.open) {
        dijalogPregleda.close();
    }
    unosNaPotvrdi = null;
    datumUnosaZaIzmjenu = null;
    datumNacrtaZaZavrsetak = null;
    pocetniKilometriRucnoUneseni = false;
    document.getElementById("kilometri-pocetni").readOnly = false;
    poljeDatuma.disabled = false;
    prikaziPregledPerioda();
});

poljeDatuma.addEventListener("change", () => {
    odaberiKonfiguracijuZaDatum();
    pocetniKilometriRucnoUneseni = false;
    document.getElementById("kilometri-pocetni").value = "";
    void ucitajPredlozenePocetneKilometre();
});
radioVrsteDana.forEach((radio) => radio.addEventListener("change", postaviVrstuDana));

for (const opcija of ["cekanje", "stranka", "bonus"]) {
    formaUnosa.querySelector(`[data-opcija-ukljuci="${opcija}"]`).addEventListener("change", () => {
        azurirajPoljeOpcije(opcija);
    });
}

document.getElementById("kilometri-pocetni").addEventListener("input", () => {
    pocetniKilometriRucnoUneseni = true;
    azurirajRazlikuKilometara();
});
document.getElementById("kilometri-zavrsni").addEventListener("input", azurirajRazlikuKilometara);
document.getElementById("dugme-dodaj-turu").addEventListener("click", () => {
    listaTura.append(napraviTuru(listaTura.children.length + 1));
    osvjeziTure();
});
document.getElementById("dugme-izmeni-unos").addEventListener("click", () => {
    dijalogPregleda.close();
});
dugmePotvrdi.addEventListener("click", sacuvajUnos);
dugmeSacuvajPocetak.addEventListener("click", sacuvajPocetakVoznje);

formaUnosa.addEventListener("submit", async (dogadjaj) => {
    dogadjaj.preventDefault();
    porukaUnosa.textContent = "";

    if (!konfiguracijaZaDatum) {
        porukaKonfiguracije.textContent = "Za ovaj datum ne postoji važeća konfiguracija cijena.";
        return;
    }

    try {
        const { podaci, kilometri } = napraviPodatkeZaSlanje();
        porukaUnosa.textContent = "Pripremam pregled...";
        dugmePregled.disabled = true;
        await posaljiZaPregled(podaci, kilometri);
    } catch (greska) {
        porukaUnosa.textContent = `Greška: ${greska.message || "Unos nije validan."}`;
    } finally {
        dugmePregled.disabled = false;
    }
});

resetujTure();
