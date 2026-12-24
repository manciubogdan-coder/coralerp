# LRD Senior Bridge v7.2 — LRD Command + Cash flow Coral

Datele rămân în Senior. Programul nu mai copiază baza: transmite doar lista tabelelor și coloanelor, apoi răspunde la cererile aplicației. Nu deschide niciun port către SQL pe internet. Conexiunile sunt pornite din rețeaua firmei, cu mesaje semnate.

## Activarea Cash flow Coral
1. Oprește puntea LRD existentă. Înlocuiește doar folderul `src` și `package.json` cu cele din această arhivă. Păstrează `.env` și datele SQL existente.
2. Adaugă în `.env` cele două câmpuri din `coral.env.example`: `CORAL_BRIDGE_URL` și `CORAL_BRIDGE_TOKEN`. Cheia este cea copiată din formularul securizat Coral, nu `BRIDGE_TOKEN` al LRD Command.
3. Pornește din nou `Porneste.bat`; trebuie să apară versiunea 7.2.0 și „Coral Cash flow: legatura LRD pornita”.
4. În Coral → Administrativ → Cash flow → Long Road Distribution apasă „Actualizează din Senior”.

Nu schimba `LRD_SYNC_URL`, `BRIDGE_TOKEN` sau câmpurile `ERP_DB_*`. Nu trebuie actualizat programul `senior-erp-mirror` Coral pentru LRD. Puntea folosește aceeași bază și același cont LRD; cele două aplicații au cozi și chei separate. O întrerupere a uneia nu blochează cealaltă. Coral primește doar rezultatele citirilor solicitate, nu o copie integrală. Legătura Coral execută numai SELECT verificate, folosind contul SQL de citire existent.

## Instalare originală LRD Command
1. Închide fereastra legăturii vechi (v6). Nu lăsa două versiuni să ruleze în paralel.
2. Extrage arhiva v7.1 peste folderul existent. Păstrează fișierul `.env` completat.
3. Publică aplicația cu modificările noi.
4. Păstrează `BRIDGE_TOKEN` existent; dacă nu ai cheie, genereaz-o în **Date Senior** și pune-o în `.env`.
5. Pornește `Porneste.bat`. Node.js LTS este necesar; programul instalează dependențele dacă lipsesc.
6. `Pornire-automata.bat` adaugă pornirea la conectarea în Windows, nu un serviciu Windows.

## Funcționare
- Verifică cererile la 3 secunde. Consultă SQL doar când există o cerere; structura se verifică la 5 minute.
- **Date Senior**: tabel și căutare, câte 50 de rânduri per pagină, fără limita veche de 200.000 de rânduri per tabel.
- **Financiar, Management, Profit curse**: facturile și repartizările pe centre sunt citite pentru perioada aleasă în aplicație (orice interval de zile), plus facturile de furnizori din cele 3 luni dinainte, pentru ultimul preț pe litru și ultima rată de leasing. Nimic nu se salvează în Cloud. Limitele de raport sunt verificate: se refuză raportul incomplet.
- LRD Command nu acceptă SQL arbitrar; legătura Coral acceptă numai SELECT validate, solicitate prin coada internă protejată. Coloanele binare și cele cu nume de parole, chei sau tokenuri nu sunt transmise.
- Răspunsul solicitat este păstrat temporar în Cloud până la citire (maximum un minut de valabilitate), apoi șters. Cererile expirate sunt curățate la următorul mesaj al legăturii. Nu există o oglindă integrală.
- Fără calculatorul pornit și internet, aplicația arată o eroare, nu date vechi prezentate drept actuale.
- Logurile rămân în `logs/`; nu conțin rândurile din Senior. Folderul vechi `stare/` nu mai este folosit.

## Erori
Verifică serverul, contul SQL de citire, `BRIDGE_TOKEN`, ceasul Windows și că aplicația nouă a fost publicată. Nu expune portul SQL pe internet.


v7.1 adaugă citirea plăților de salarii și diurne din extrasele de bancă (`BankStatement.TempMonetaryTransaction`), doar la cerere și doar pentru administrator.
