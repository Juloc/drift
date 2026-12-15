# Werkstatt und Pass für drift

Nur die zwölf Schlüssel aus profiles.js für die Fahrzeugauswahl verwenden. Elf entsprechen den heutigen GLB-Dateinamen ohne Endung. ae86 bezeichnet den schwarzen Wagen aus dem älteren lokalen Datenpaket. Keine Fahrzeuge sind enthalten. Maße gelten für die am 14.12.2026 geprüften Szenen in Metern, Y oben.

## Werkstatt

```js
import {createWorkshop, loadParts, slots, profiles} from './fitment/workshop.js';
import {readAE86} from './fitment/ae86.js';
import {createDriftMaterial} from './materials/drift-materials.js';

const loader = new GLTFLoader();
const lib = await loadParts(loader); // einmal teilen, auch bei Fahrzeugwechsel
const id = '180sx';
const car = (await loader.loadAsync('./cars/real/' + id + '.glb')).scene;
// Für ae86 stattdessen readAE86(THREE, legacyPack) verwenden.
const holder = new THREE.Group();
holder.add(car);
if (profiles[id].turn < 0) holder.rotation.y = Math.PI;
scene.add(holder);

const paint = createDriftMaterial(THREE, 'metallic', {color: '#413b56'});
car.traverse(o => {
  if (o.isMesh && o.material.name.startsWith('paint__')) o.material = paint;
});
const shop = createWorkshop(THREE, car, id, lib, {paint});
shop.apply({
  rim: 'triple-split', brake: 'large', exhaust: 'heatcut', wing: 'bridge',
  flare: 'club', lip: 'street', skirt: 'track', rear: 'club', diffuser: 'track'
});
shop.set('wing','flush');
shop.set('rear',null); // nur die Heckschürze abnehmen
const saved = shop.config; // pro Fahrzeug-ID als JSON speichern
shop.apply({}); // Serienteile wieder einblenden
shop.apply(saved);
```

Die Vorlagen in lib werden geteilt. Bei Bedarf nur die ausgewählten GLBs als Objekt mit dem Dateinamen ohne Endung laden. Für Bremssättel auch brake-disc bereitstellen. Die Methode apply ersetzt die gesamte Teileliste. set ändert genau einen Eintrag. Ein leeres Feld bedeutet Serie. slots enthält die erlaubten Auswahlwerte und ist für die Auswahllisten gedacht. Für die Karosserie entspricht street der Grunddatei ohne Suffix, club und track sind eigene GLBs.

Das Profil verwendet die unveränderte Wurzel der geladenen Szene. Eine bestehende Normalisierung des Spiels, eine Drehung zur Fahrtrichtung und den Maßstab nur am gemeinsamen äußeren Elternknoten anwenden. Bei bereits passender Ausrichtung die Drehung von holder weglassen. Die elf neuen Modelle zeigen lokal nach +Z, der schwarze AE86 nach −Z. Bei anders benannten Radgruppen die ursprünglichen Rad-Meshes als Array wheelMeshes übergeben. Im AE86-Adapter nur den ersten Eintrag der lokalen cars.json verarbeiten.

Felgen aktivieren einen passenden Reifen an jedem gemessenen Radzentrum. Bremsscheiben drehen mit, Sättel bleiben am Lenkgelenk. Pro Frame die eigenen Werte über shop.pose('fl', {steer, spin, travel, camber}) setzen. Schlüssel fl, fr, rl, rr beziehen sich auf das auf −Z ausgerichtete Fahrzeug. Winkel in Radiant, Federweg in Metern, spin absolut um die positive X-Achse. Originale Räder steuert das Spiel. shop.dispose() vor dem Entfernen der Szene aufrufen. Extern übergebene Lacke und die gemeinsam genutzten Vorlagen bleiben Eigentum des Aufrufers.

Die Abdeckung serienmäßiger Flügel verwendet bei drei Modellen einen temporären Index für die Anzeigekopie. Bei integrierten Heckkanten bleibt die Auflage erhalten. Das GLB auf der Festplatte bleibt unverändert. Bei neu exportierter Karosserie die Masken und Höhen in profiles.js erneut prüfen. Gleiches gilt für integrierte Serienendrohre. Der Aufbau ist für visuelles Tuning gedacht. Federweg, Lenkeinschlag, Kollisionen und die Abstände bei extremer Tieferlegung im Spiel prüfen.

## Abendlicht und Streckenrand

```js
import {createPassLight, plantVerge} from './materials/pass-light.js';

renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.055;
const pass = createPassLight(THREE, renderer, scene, {
  azimuth: -1.021, height: .141, haze: .006
});
// In der bestehenden Schleife mit der Weltposition des Wagens aufrufen
pass.follow(carWorldPosition);
```

Der Himmel bleibt beim Drehen der Kamera weltfest. Das Modul berechnet die PMREM-Reflexion beim Einrichten. Die Bergketten sind Teil des Himmels. Alte Himmelskugeln und doppelte Sonnenlichter während der Nutzung ausblenden. Bei Streckenwechsel pass.dispose() aufrufen. Für Nacht und Wetter bleiben die vier Panoramen separat verfügbar.

plantVerge(THREE, scene, {pine, sakura}, sample, {length: 160, seed: 34}) streut Bäume, Büsche und Steine in Instanzen. Als Modelle die geladenen GLB-Szenen einsetzen. Für wiederkehrende Bäume genügen die Versionen aus lod1/props. Die Funktion sample(s, side, offset) liefert eine Weltposition auf dem Boden oder null für Sperrflächen, Brücken und Sichtachsen. s ist die Entfernung am Streckenabschnitt in Metern. side ist −1 oder +1. offset ist der zusätzliche Abstand außerhalb des Fahrbahnrands. Über den Rückgabewert dispose() den Abschnitt wieder freigeben. Die Auswahl der Detailstufe und der Abstand für den Wechsel bleiben beim Spiel.

Die lokale HTML-Anprobe enthält nur Teile, Licht und Umgebung. Für das komplette Fahrzeug die elf GLBs über den Dateidialog auswählen. Die lokale cars.json lässt sich zusätzlich für den schwarzen AE86 öffnen. Kein Upload. Die Vorschau speichert die Teileauswahl pro Fahrzeug lokal, sofern der Browser dies zulässt.

