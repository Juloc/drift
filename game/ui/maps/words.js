// The builder's words. The page is written in English; say() gives the German for it, as the game's other panels are in both.
// A sentence with numbers in it is a pattern; what has no German here stays English.
const DE = {
  'Map builder': 'Strecken bauen', Menu: 'Menü', 'Back to the game': 'Zurück zum Spiel', Test: 'Testen', 'Drive this place now': 'Diese Strecke jetzt fahren',
  'Unnamed place': 'Strecke ohne Namen', New: 'Neu', Open: 'Öffnen', Save: 'Speichern', Examples: 'Beispiele', 'Load an example': 'Ein Beispiel laden', 'Name of the place': 'Name der Strecke',
  'Sakura pass': 'Sakura-Pass', 'Maple descent (A to B)': 'Ahorn-Abfahrt (A nach B)', 'Harbour ring (circuit)': 'Hafenring (Rundkurs)', 'Car park eight (ground)': 'Parkplatz-Acht (Platz)',
  Undo: 'Rückgängig', Redo: 'Wiederholen', Fit: 'Alles', 'Show the whole place': 'Die ganze Strecke zeigen', Tools: 'Werkzeuge',
  Select: 'Auswahl', Point: 'Punkt', Start: 'Start', Zone: 'Zone', Clip: 'Clip', Cone: 'Kegel', Tyres: 'Reifen', Barrel: 'Fass', Sign: 'Schild', Lamp: 'Lampe', Thing: 'Ding',
  cone: 'Kegel', tyres: 'Reifen', barrel: 'Fass', sign: 'Schild', lamp: 'Lampe',
  'The place seen from above': 'Die Strecke von oben', 'The height of the road along its way': 'Die Höhe der Straße entlang des Wegs', 'The height of the road along its way shows here.': 'Hier steht die Höhe der Straße entlang des Wegs.',
  Chosen: 'Gewählt', Place: 'Strecke', Checks: 'Prüfung', 'Nothing chosen': 'Nichts gewählt',
  'Point: click on the map to add a point of the road; click on the road to put one in between. Drag a point to move it.': 'Punkt: Tippe auf die Karte für einen neuen Punkt der Straße, auf die Straße für einen dazwischen. Ziehe einen Punkt, um ihn zu bewegen.',
  'Click the first point again to close the loop.': 'Tippe den ersten Punkt noch einmal an, um die Runde zu schließen.',
  'Cone, Tyres, Barrel, Sign, Lamp, Clip: click to set one down. Zone: click beside the road.': 'Kegel, Reifen, Fass, Schild, Lampe, Clip: Tippe, um eins hinzustellen. Zone: Tippe neben die Straße.',
  'Select: click a thing to change it here. Drag the map to move it, pinch or use the wheel to zoom.': 'Auswahl: Tippe ein Ding an, um es hier zu ändern. Ziehe die Karte, zoome mit zwei Fingern oder dem Mausrad.',
  Height: 'Höhe', Width: 'Breite', Banking: 'Neigung', 'Add a point after': 'Punkt danach einfügen', Delete: 'Löschen', 'From here to the next point': 'Von hier bis zum nächsten Punkt',
  'Left edge': 'Linker Rand', 'Right edge': 'Rechter Rand', Trees: 'Bäume', Lamps: 'Lampen', 'as the place': 'wie die Strecke',
  rail: 'Leitplanke', wall: 'Mauer', kerb: 'Bordstein', open: 'offen', none: 'keine', left: 'links', right: 'rechts', both: 'beide',
  Kind: 'Art', pass: 'Pass', ground: 'Platz', circuit: 'Rundkurs', city: 'Stadt', Shape: 'Form', 'A to B': 'A nach B', Loop: 'Runde', Laps: 'Runden',
  Mood: 'Stimmung', Time: 'Tageszeit', Season: 'Jahreszeit', Weather: 'Wetter', sunset: 'Abend', night: 'Nacht', morning: 'Morgen', blossom: 'Blüte', autumn: 'Herbst', winter: 'Winter', clear: 'klar', mist: 'Nebel', rain: 'Regen',
  Heading: 'Richtung', 'a band along the outside edge': 'ein Band am äußeren Rand', From: 'Von', To: 'Bis', Side: 'Seite', 'Radius of its ring': 'Radius des Rings',
  'Start line': 'Startlinie', 'the grid stands behind it, gate 1 is on it': 'die Startplätze stehen dahinter, Tor 1 steht darauf', 'Start line at': 'Startlinie bei', 'A gate every': 'Ein Tor alle', 'Grid slots': 'Startplätze',
  'The place': 'Die Strecke', 'Start and gates': 'Start und Tore', Scenery: 'Umgebung', 'for every stretch that says nothing else': 'für jedes Stück ohne eigene Angabe',
  Ground: 'Platz', 'no rectangle of its own': 'kein eigenes Rechteck', 'Fit it around the line': 'Um die Linie legen', None: 'Keins', More: 'Mehr', 'Number of the place': 'Nummer der Strecke', 'Drive it the other way': 'Andersherum fahren',
  Figures: 'Zahlen', Length: 'Länge', Corners: 'Kurven', Tightest: 'Engste Kurve', 'no bend': 'keine Kurve', Heights: 'Höhen', Steepest: 'Steilste Stelle', Gates: 'Tore', Things: 'Dinge', Points: 'Punkte',
  'Nothing wrong: this place can be used.': 'Alles in Ordnung: Diese Strecke kann gefahren werden.', 'checks passed': 'Prüfung bestanden',
  'A loop needs three points.': 'Eine Runde braucht drei Punkte.', 'The loop is closed.': 'Die Runde ist geschlossen.', 'No more points fit in a place.': 'Mehr Punkte passen nicht in eine Strecke.',
  'Draw the road first.': 'Zeichne zuerst die Straße.', 'Draw the road first: a place needs its line.': 'Zeichne zuerst die Straße.', 'Click beside the road: a zone runs along its edge.': 'Tippe neben die Straße: Eine Zone läuft an ihrem Rand.',
  'A new place. Click on the map to set the first point of the road.': 'Eine neue Strecke. Tippe auf die Karte für den ersten Punkt der Straße.',
  'The road crosses itself.': 'Die Straße kreuzt sich selbst.', 'The road leaves the ground.': 'Die Straße verlässt den Platz.', 'The run from the start line to the finish is shorter than 50 m.': 'Vom Start bis zum Ziel sind es weniger als 50 m.',
  'The place on this device is not readable.': 'Die Strecke auf diesem Gerät ist nicht lesbar.', 'The place on this device is broken.': 'Die Strecke auf diesem Gerät ist kaputt.',
  'This device does not keep the place (private window or full storage).': 'Dieses Gerät behält die Strecke nicht (privates Fenster oder voller Speicher).'
};
const THINGS = { point: ['Punkt', 'Punkte'], corner: ['Kurve', 'Kurven'], error: ['Fehler', 'Fehler'], warning: ['Warnung', 'Warnungen'], zone: ['Zone', 'Zonen'], clip: ['Clip', 'Clips'] };
const things = (n, one) => `${n} ${THINGS[one][n === '1' ? 0 : 1]}`;
const COUNT = '(\\d+) (point|corner|error|warning|zone|clip)s?';
const PATTERNS = [
  [new RegExp(`^${COUNT}$`), (m) => things(m[1], m[2])],
  [new RegExp(`^${COUNT} · take Point and click on the map$`), (m) => things(m[1], m[2]) + ' · nimm Punkt und tippe auf die Karte'],
  [new RegExp(`^(\\d+) · ${COUNT} · ${COUNT}$`), (m) => `${m[1]} · ${things(m[2], m[3])} · ${things(m[4], m[5])}`],
  [/^(Point|Clip|Drift zone) (\d+)(?: of (\d+))?$/, (m) => `${{ Point: 'Punkt', Clip: 'Clip', 'Drift zone': 'Driftzone' }[m[1]]} ${m[2]}${m[3] ? ' von ' + m[3] : ''}`],
  [/^Checks \((\d+)\)$/, (m) => `Prüfung (${m[1]})`],
  [/^(.+): (less|more)$/, (m) => `${say(m[1])}: ${m[2] === 'less' ? 'weniger' : 'mehr'}`],
  [/^tightest (.+)$/, (m) => 'engste ' + (m[1] === 'none' ? 'keine' : m[1])],
  [/^(.+ m) at (.+ m)$/, (m) => `${m[1]} bei ${m[2]}`],
  [/^(-?[\d.]+) to (-?[\d.]+ m)$/, (m) => `${m[1]} bis ${m[2]}`],
  [/^Loaded: (.*)$/, (m) => 'Geladen: ' + m[1]],
  [/^Saved (.+), with (\d+) errors? the checks found: .*$/, (m) => `${m[1]} gespeichert, aber mit ${m[2]} Fehler(n) der Prüfung: So nimmt das Spiel sie nicht.`],
  [/^Saved (.+)$/, (m) => m[1] + ' gespeichert'],
  [/^Not (saved|ready to drive): (.*)$/, (m) => `${m[1] === 'saved' ? 'Nicht gespeichert' : 'Noch nicht fahrbar'}: ${say(m[2])}`],
  [/^(.+) is not a JSON file\.$/, (m) => m[1] + ' ist keine JSON-Datei.'],
  [/^(.+) is not a place: (.*)$/, (m) => `${m[1]} ist keine Strecke: ${m[2]}`],
  [/^(.+) is too big to be a place\.$/, (m) => m[1] + ' ist zu groß für eine Strecke.'],
  [/^Could not load the example (.+)$/, (m) => `Das Beispiel ${m[1]} ließ sich nicht laden`],
  [/^The file: (.*)$/, (m) => 'Die Datei: ' + m[1]],
  [/^Error: (.*)$/, (m) => 'Fehler: ' + m[1]],
  // the checks of sim/maps/geometry.mjs
  [/^A (loop|road) needs at least (\d) points that lie apart\.$/, (m) => `Eine ${m[1] === 'loop' ? 'Runde' : 'Straße'} braucht mindestens ${m[2]} Punkte mit Abstand.`],
  [/^Points (\d+) and (\d+) lie closer than (.+): the line kinks there\.$/, (m) => `Die Punkte ${m[1]} und ${m[2]} liegen näher als ${m[3]}: Dort knickt die Linie.`],
  [/^Too tight: radius (.+), a road (.+) wide needs (.+)\.$/, (m) => `Zu eng: Radius ${m[1]}, eine ${m[2]} breite Straße braucht ${m[3]}.`],
  [/^The line crosses itself at (\d+)° .*$/, (m) => `Die Linie kreuzt sich mit ${m[1]}° (auf einem Platz in Ordnung).`],
  [/^The road runs (.+) over itself: .*$/, (m) => `Die Straße führt ${m[1]} über sich selbst: Dafür bräuchte es eine Brücke, die es noch nicht gibt.`],
  [/^Too near another stretch: (.+) between the centre lines, (.+) needed\.$/, (m) => `Zu nah an einem anderen Stück: ${m[1]} zwischen den Mittellinien, nötig sind ${m[2]}.`],
  [/^Steep: (\d+ %) \(over (\d+ %)\)\.$/, (m) => `Steil: ${m[1]} (über ${m[2]}).`],
  [/^The start line \((.+)\) lies past the end of the line \((.+)\)\.$/, (m) => `Die Startlinie (${m[1]}) liegt hinter dem Ende der Linie (${m[2]}).`],
  [/^The grid needs (.+) of road behind the start line, there are (.+)\.$/, (m) => `Die Startplätze brauchen ${m[1]} Straße hinter der Startlinie, da sind ${m[2]}.`],
  [/^The loop is too short for its grid \((.+)\)\.$/, (m) => `Die Runde ist zu kurz für ihre Startplätze (${m[1]}).`],
  [/^The road is too narrow at the start for two cars side by side \((.+)\)\.$/, (m) => `Die Straße ist am Start zu schmal für zwei Autos nebeneinander (${m[1]}).`],
  [/^Another stretch runs through gate (\d+): .*$/, (m) => `Ein anderes Stück läuft durch Tor ${m[1]}: Verschiebe die Startlinie oder ändere den Torabstand.`],
  [/^Zone (\d+) lies past the end of the line\.$/, (m) => `Zone ${m[1]} liegt hinter dem Ende der Linie.`],
  [/^Clip (\d+) is (.+) from the road\.$/, (m) => `Clip ${m[1]} ist ${m[2]} von der Straße entfernt.`],
  [/^(\d+) things? stands? outside the bounds\.$/, (m) => `Außerhalb der Grenzen: ${m[1]} Ding(e).`],
  [/^The road is longer than (.+)\.$/, (m) => `Die Straße ist länger als ${m[1]}.`]
];

/** The German for the page's English words; words it does not know come back as they are. */
export function say(words) {
  if (Object.hasOwn(DE, words)) return DE[words];
  for (const [pattern, make] of PATTERNS) {
    const m = pattern.exec(words);
    if (m) return make(m);
  }
  return words;
}

/** Puts the page's own words (index.html) into German. */
export function sayPage(root) {
  for (const node of root.querySelectorAll('h1, button, option')) if (node.textContent) node.textContent = say(node.textContent);
  for (const node of root.querySelectorAll('[aria-label]')) node.setAttribute('aria-label', say(node.getAttribute('aria-label')));
  for (const node of root.querySelectorAll('[title]')) node.title = say(node.title);
}
