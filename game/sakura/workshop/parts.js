// The workshop's parts catalogue. Plain data, no code: build.js turns a choice of parts into the figures the
// physics uses, ui.js draws it. Every part is free for now.
//
// category   id, icon (place in icons.svg), name (short: for a narrow label), view (where the camera looks), slots
// slot       one place on the car that holds exactly one part; its first part is the stock one
// part       id, name, text (one line: what it does), and its effect on the car's figures (build.js lists them):
//              mul  figure x factor        add  figure + amount        set  figure = value
//            tune: the sliders this part allows (a stock part has none). A slider has a real unit, a range and
//            the value it starts with (and `stock`: what a stock car has there, if the range holds it); `by` shows it under another slot's part, which must then be fitted
//            (the boost of a turbo is only adjustable with a boost controller). `per` scales the range to the car:
//            'spring' = multiples of the car's stock wheel rate, 'final' = the car's own final drive as the start.
//            needs: the part only works with one of the named parts in another slot (and what the button says then).
//            look: what the part shows on the car: a slot and part of the fitting kit (fit/workshop.js `slots`),
//            or the underglow's colour (visual/look.js); such a part may have no effect on the figures.
// slot       pick: true marks a choice among equals (designs, colours), not stages: no stage dots on its tiles.

// (\u00ad is a soft hyphen: where a long German name may break on a narrow card)
const n = (de, en = de) => ({ de, en });
const stock = (de, en) => ({ id: 'stock', name: n('Serie', 'Stock'), text: n(de, en) });
// A part for the eye only: a name, a line of text and what it shows.
const only = (id, de, en, textDe, textEn, look) => ({ id, name: n(de, en), text: n(textDe, textEn), look });

export const catalogue = [
  {
    id: 'engine',
    icon: 0,
    name: n('Motor', 'Engine'),
    view: 'front',
    slots: [
      {
        id: 'intake',
        name: n('Ansaugung', 'Intake'),
        parts: [
          stock('Luftfilterkasten ab Werk.', 'The factory airbox.'),
          {
            id: 'filter',
            name: n('Sport\u00adluft\u00adfilter', 'Sport air filter'),
            text: n('Der Motor atmet freier: etwas mehr Leistung oben.', 'The engine breathes more freely: a little more power at the top.'),
            mul: { power: 1.02, peak: 1.01 }
          },
          {
            id: 'coldair',
            name: n('Kaltluft-Ansau\u00adgung', 'Cold-air intake'),
            text: n('Kalte Luft von vorn, kurzes Rohr: mehr Leistung und Drehmoment.', 'Cold air from the front through a short pipe: more power and torque.'),
            mul: { power: 1.04, peak: 1.02 }
          }
        ]
      },
      {
        id: 'cams',
        name: n('Nockenwellen', 'Camshafts'),
        parts: [
          stock('Zahme Steuerzeiten für den Alltag.', 'Mild timing for the road.'),
          {
            id: 'road',
            name: n('Sport\u00adnocken 264°', 'Fast-road cams 264°'),
            text: n('Mehr Leistung bei hoher Drehzahl, unten etwas weniger Zug.', 'More power at high revs, a little less pull low down.'),
            mul: { power: 1.05, peak: 0.99 }
          },
          {
            id: 'race',
            name: n('Renn\u00adnocken 280°', 'Race cams 280°'),
            text: n('Viel Leistung oben, spürbar weniger Drehmoment unten.', 'A lot of power at the top, clearly less torque low down.'),
            mul: { power: 1.09, peak: 0.97 }
          }
        ]
      },
      {
        id: 'ecu',
        name: n('Steuergerät', 'ECU'),
        parts: [
          stock('Kennfeld ab Werk.', 'The factory map.'),
          {
            id: 's1',
            name: n('Stufe 1', 'Stage 1'),
            text: n('Angepasstes Kennfeld für Zündung und Gemisch.', 'A remap of ignition and fuelling.'),
            mul: { power: 1.03, peak: 1.03 }
          },
          {
            id: 's2',
            name: n('Stufe 2', 'Stage 2'),
            text: n('Schärferes Kennfeld für Ansaugung und Auspuff.', 'A sharper map for intake and exhaust.'),
            mul: { power: 1.06, peak: 1.06 }
          },
          {
            id: 's3',
            name: n('Stufe 3', 'Stage 3'),
            text: n('Frei programmierbares Steuergerät, auf dem Prüfstand abgestimmt.', 'A stand-alone ECU, mapped on the dyno.'),
            mul: { power: 1.09, peak: 1.09 }
          }
        ]
      }
    ]
  },
  {
    id: 'boost',
    icon: 1,
    name: n('Aufladung', 'Forced induction'),
    short: n('Aufladung', 'Turbo'),
    view: 'front',
    slots: [
      {
        id: 'turbo',
        name: n('Turbolader', 'Turbocharger'),
        parts: [
          { id: 'stock', name: n('Ohne', 'None'), text: n('Kein zusätzlicher Lader.', 'No added turbo.') },
          {
            id: 'small',
            name: n('Kleiner Turbo', 'Small turbo'),
            text: n('Spricht früh an, 0,57 bar: Drehmoment aus der Mitte.', 'Spools early, 0.57 bar: torque from the mid-range.'),
            set: { turbo: 1, boost: 0.57, spool: 0.36, lag: 6 },
            tune: [{ id: 'boost', by: ['boostctl', 'ebc'], name: n('Ladedruck', 'Boost'), unit: 'bar', min: 0.3, max: 0.8, step: 0.01, value: 0.57, stock: 0.57 }]
          },
          {
            id: 'big',
            name: n('Großer Turbo', 'Big turbo'),
            text: n('Spricht spät an, 1,08 bar: viel Leistung oben, deutliches Turboloch.', 'Spools late, 1.08 bar: a lot of power at the top, clear lag.'),
            set: { turbo: 2, boost: 1.08, spool: 0.52, lag: 3 },
            tune: [{ id: 'boost', by: ['boostctl', 'ebc'], name: n('Ladedruck', 'Boost'), unit: 'bar', min: 0.6, max: 1.4, step: 0.01, value: 1.08, stock: 1.08 }]
          }
        ]
      },
      {
        id: 'boostctl',
        name: n('Ladedruckregler', 'Boost controller'),
        parts: [
          { id: 'stock', name: n('Ohne', 'None'), text: n('Fester Ladedruck über die Druckdose.', 'Fixed boost from the wastegate spring.') },
          {
            id: 'ebc',
            name: n('Elektro\u00adnischer Regler', 'Electronic controller'),
            text: n('Macht den Ladedruck des Turbos einstellbar. Braucht einen Turbo.', 'Makes the turbo’s boost adjustable. Needs a turbo.'),
            needs: ['turbo', ['small', 'big']]
          }
        ]
      }
    ]
  },
  {
    id: 'exhaust',
    icon: 2,
    name: n('Auspuff', 'Exhaust'),
    view: 'rear',
    slots: [
      {
        id: 'exhaust',
        name: n('Abgasanlage', 'Exhaust system'),
        parts: [
          stock('Leise, mit allen Schalldämpfern.', 'Quiet, with every silencer.'),
          {
            id: 'catback',
            name: n('Sport\u00adanlage ab Kat', 'Cat-back system'),
            text: n('Doppelrohr, kerniger Klang, etwas mehr Leistung.', 'Twin tips, a throaty sound, a little more power.'),
            set: { pipe: 1 },
          },
          {
            id: 'straight',
            name: n('Durch\u00adgehendes Rohr', 'Straight pipe'),
            text: n('Titanrohr ohne Dämpfer: laut, knallt beim Gaswegnehmen, noch etwas mehr Leistung.', 'Titanium without silencers: loud, pops on lift-off, a little more power again.'),
            set: { pipe: 2 }
          }
        ]
      },
      {
        id: 'tips',
        name: n('Endrohr', 'Tail pipe'),
        pick: true,
        parts: [
          { id: 'stock', name: n('Serie', 'Stock'), text: n('Das Endrohr des Modells.', 'The model’s own tail pipe.') },
          only('small', 'Schlicht', 'Plain', 'Kleines rundes Endrohr.', 'A small round tip.', { exhaust: 'stock' }),
          only('large', 'Groß', 'Large', 'Ein großes rundes Endrohr.', 'One large round tip.', { exhaust: 'large' }),
          only('twin', 'Doppelrohr', 'Twin', 'Zwei runde Endrohre nebeneinander.', 'Two round tips side by side.', { exhaust: 'twin' }),
          only('heatcut', 'Titan schräg', 'Slash-cut titanium', 'Schräg geschnitten, mit Anlauffarben.', 'Slash-cut, with heat colours.', { exhaust: 'heatcut' }),
          only('oval', 'Oval', 'Oval', 'Breites ovales Edelstahlrohr.', 'A wide oval steel tip.', { exhaust: 'oval' }),
          only('quad', 'Vierrohr', 'Quad', 'Vier Rohre in zwei Paaren.', 'Four tips in two pairs.', { exhaust: 'quad' }),
          only('trapezoid', 'Trapezblende', 'Trapezoid', 'Dunkle Trapezblende mit geteilter Öffnung.', 'A dark trapezoid trim with a split mouth.', { exhaust: 'trapezoid' }),
          only('upturn', 'Hochgezogen', 'Upswept', 'Zwei Rohre, nach oben gebogen.', 'Two tips, bent upwards.', { exhaust: 'upturn' })
        ]
      }
    ]
  },
  {
    id: 'drivetrain',
    icon: 3,
    name: n('Antrieb', 'Drivetrain'),
    view: 'rear',
    slots: [
      {
        id: 'clutch',
        name: n('Kupplung und Schwungrad', 'Clutch and flywheel'),
        parts: [
          stock('Hält das Serien-Drehmoment mit Reserve.', 'Holds the stock torque with some reserve.'),
          {
            id: 'sport',
            name: n('Sport\u00adkupplung', 'Sport clutch'),
            text: n('Hält mehr Drehmoment; das erleichterte Schwungrad lässt den Motor schneller drehen.', 'Holds more torque; the lightened flywheel lets the engine rev faster.'),
            set: { clutch: 2.2 },
            mul: { fly: 0.82 }
          },
          {
            id: 'twin',
            name: n('Zwei\u00adscheiben-Renn\u00adkupplung', 'Twin-plate race clutch'),
            text: n('Für hohes Turbo-Drehmoment; sehr leichtes Schwungrad, der Motor dreht sofort hoch.', 'For big turbo torque; a very light flywheel, the engine revs at once.'),
            set: { clutch: 3.2 },
            mul: { fly: 0.62 }
          }
        ]
      },
      {
        id: 'final',
        name: n('Achsübersetzung', 'Final drive'),
        parts: [
          stock('Die Übersetzung ab Werk.', 'The factory ratio.'),
          {
            id: 'short',
            name: n('Kurze Über\u00adsetzung', 'Short final drive'),
            text: n('10 % kürzer: mehr Zug in jedem Gang, weniger Endgeschwindigkeit.', '10 % shorter: more pull in every gear, less top speed.'),
            mul: { final: 1.1 }
          },
          {
            id: 'quick',
            name: n('Schnell\u00adwechsel-Achse', 'Quick-change rear end'),
            text: n('Radsätze zum Wechseln: die Übersetzung ist einstellbar.', 'Swappable gear sets: the ratio is adjustable.'),
            tune: [{ id: 'ratio', per: 'final', name: n('Achsübersetzung', 'Final drive ratio'), unit: ': 1', min: 3.2, max: 5.2, step: 0.01 }]
          }
        ]
      },
      {
        id: 'diff',
        name: n('Differential', 'Differential'),
        parts: [
          { id: 'stock', name: n('Serien-Sperre', 'Factory LSD'), text: n('Visko-Sperre ab Werk: koppelt die Hinterräder weich.', 'The factory viscous unit: couples the rear wheels softly.') },
          {
            id: 'open',
            name: n('Offen', 'Open'),
            text: n('Keine Sperre: das entlastete Rad dreht durch, das Heck bleibt ruhig.', 'No lock: the unloaded wheel spins, the tail stays calm.'),
            set: { diffPower: 0, diffCoast: 0, diffCap: 0 }
          },
          {
            id: 'lsd15',
            name: n('1,5-Wege-Sperre', '1.5-way LSD'),
            text: n('Sperrt voll unter Gas, halb im Schub: stabil beim Einlenken.', 'Locks fully on power, half on overrun: stable on turn-in.'),
            set: { diffWay: 0.5 },
            tune: [{ id: 'lsd', name: n('Sperrwert', 'Lock'), unit: '%', min: 20, max: 100, step: 5, value: 60 }]
          },
          {
            id: 'lsd2',
            name: n('2-Wege-Sperre', '2-way LSD'),
            text: n('Sperrt unter Gas und im Schub gleich: das Heck kommt auch beim Gaswegnehmen.', 'Locks the same on power and overrun: the tail steps out on lift-off too.'),
            set: { diffWay: 1 },
            tune: [{ id: 'lsd', name: n('Sperrwert', 'Lock'), unit: '%', min: 20, max: 100, step: 5, value: 60 }]
          },
          {
            id: 'welded',
            name: n('Ver\u00adschweißt', 'Welded'),
            text: n('Beide Hinterräder starr verbunden: bricht sofort und berechenbar aus.', 'Both rear wheels locked together: breaks away at once and predictably.'),
            set: { diffPower: 250, diffCoast: 250, diffCap: 8000 }
          }
        ]
      }
    ]
  },
  {
    id: 'suspension',
    icon: 4,
    name: n('Fahrwerk', 'Suspension'),
    short: n('Fahrwerk', 'Chassis'),
    view: 'low',
    slots: [
      {
        id: 'suspension',
        name: n('Federn und Dämpfer', 'Springs and dampers'),
        parts: [
          stock('Weich und hoch, wie ab Werk.', 'Soft and tall, as from the factory.'),
          {
            id: 'springs',
            name: n('Sport\u00adfedern', 'Sport springs'),
            text: n('25 mm tiefer, 20 % härter: weniger Wanken.', '25 mm lower, 20 % stiffer: less roll.'),
            set: { drop: 25, stiff: 1.2 }
          },
          {
            id: 'coilovers',
            name: n('Gewinde\u00adfahrwerk', 'Coilovers'),
            text: n('Höhe, Federrate, Dämpfung, Sturz und Spur sind einstellbar.', 'Ride height, spring rate, damping, camber and toe are adjustable.'),
            tune: [
              { id: 'height', name: n('Höhe', 'Ride height'), unit: 'mm', min: -65, max: 0, step: 5, value: -40, stock: 0 },
              { id: 'spring', per: 'spring', name: n('Federrate', 'Spring rate'), unit: 'N/mm', min: 1, max: 2.3, step: 1, value: 1.35, stock: 1 },
              { id: 'damping', name: n('Dämpfung', 'Damping'), unit: n('Klicks', 'clicks'), min: 1, max: 16, step: 1, value: 9, stock: 8 },
              { id: 'camberF', name: n('Sturz vorn', 'Front camber'), unit: '°', min: -5, max: 0, step: 0.25, value: -2, stock: 0 },
              { id: 'camberR', name: n('Sturz hinten', 'Rear camber'), unit: '°', min: -5, max: 0, step: 0.25, value: -1, stock: 0 },
              { id: 'toe', name: n('Vorspur vorn', 'Front toe-in'), unit: '°', min: -0.5, max: 0.5, step: 0.05, value: 0, stock: 0 }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'steering',
    icon: 5,
    name: n('Lenkung', 'Steering'),
    view: 'nose',
    slots: [
      {
        id: 'steering',
        name: n('Lenkwinkel', 'Steering angle'),
        parts: [
          stock('38° Einschlag, ruhige Lenkung.', '38° of lock, calm steering.'),
          {
            id: 'angle1',
            name: n('Winkel-Kit Stufe 1', 'Angle kit stage 1'),
            text: n('Geänderte Achsschenkel: mehr Einschlag, direktere Lenkung.', 'Modified knuckles: more lock, quicker steering.'),
            set: { lock: 48, rack: 5.2, quick: 18, fast: 0.45, ackermann: 0.6, wheel: 10 },
            tune: [{ id: 'lock', name: n('Größter Einschlag', 'Max lock'), unit: '°', min: 40, max: 52, step: 1, value: 48 }]
          },
          {
            id: 'angle2',
            name: n('Winkel-Kit Stufe 2', 'Angle kit stage 2'),
            text: n('Drift-Querlenker und schnelle Zahnstange: großer Einschlag, kaum Ackermann.', 'Drift arms and a quick rack: big lock, hardly any Ackermann.'),
            set: { lock: 60, rack: 6.55, quick: 22, fast: 0.53, ackermann: 0.28, wheel: 8 },
            tune: [{ id: 'lock', name: n('Größter Einschlag', 'Max lock'), unit: '°', min: 52, max: 68, step: 1, value: 60 }]
          }
        ]
      }
    ]
  },
  {
    id: 'brakes',
    icon: 6,
    name: n('Bremsen', 'Brakes'),
    view: 'side',
    slots: [
      {
        id: 'brakes',
        name: n('Bremsanlage', 'Brake system'),
        parts: [
          stock('Lässt bei heißen Scheiben nach.', 'Fades when the discs get hot.'),
          {
            id: 'pads',
            name: n('Sport\u00adbeläge', 'Sport pads'),
            text: n('Etwas mehr Biss und halten deutlich mehr Hitze aus.', 'A little more bite, and they take far more heat.'),
            mul: { brakeFront: 1.06, brakeRear: 1.06 },
            set: { fade: 600 },
          },
          {
            id: 'kit',
            name: n('Große Brems\u00adanlage', 'Big brake kit'),
            text: n('Größere Scheiben und Sättel: kaum Fading, die Bremsbalance ist einstellbar.', 'Bigger discs and calipers: hardly any fade, the brake bias is adjustable.'),
            mul: { brakeFront: 1.15, brakeRear: 1.15 },
            set: { fade: 700 },
            tune: [{ id: 'bias', name: n('Bremsbalance vorn', 'Front brake bias'), unit: '%', min: 50, max: 75, step: 1, value: 63, stock: 62.6 }]
          }
        ]
      },
      {
        id: 'handbrake',
        name: n('Handbremse', 'Handbrake'),
        parts: [
          { id: 'stock', name: n('Seilzug', 'Cable'), text: n('Die Handbremse ab Werk.', 'The factory handbrake.') },
          {
            id: 'hydro',
            name: n('Hydrau\u00adlische Hand\u00adbremse', 'Hydraulic handbrake'),
            text: n('Eigener Hebel mit Hydraulik: greift schneller und fester.', 'Its own lever on hydraulics: bites faster and harder.'),
            set: { hand: 0.95, handRate: 40 }
          }
        ]
      }
    ]
  },
  {
    id: 'tyres',
    icon: 7,
    name: n('Reifen', 'Tyres'),
    view: 'side',
    slots: [
      {
        id: 'compound',
        name: n('Mischung', 'Compound'),
        parts: [
          { id: 'stock', name: n('Straße', 'Street'), text: n('Straßenreifen: gutmütig, wenig Grip.', 'Road tyres: forgiving, little grip.') },
          {
            id: 'sport',
            name: n('Sport', 'Sport'),
            text: n('Weichere Mischung: 5 % mehr Grip; der Luftdruck ist einstellbar.', 'A softer compound: 5 % more grip; the pressure is adjustable.'),
            mul: { grip: 1.05 },
            tune: [{ id: 'pressure', name: n('Luftdruck', 'Pressure'), unit: 'bar', min: 1.5, max: 2.6, step: 0.05, value: 2, stock: 2 }]
          },
          {
            id: 'semi',
            name: n('Semi-Slick', 'Semi-slick'),
            text: n('Fast ein Rennreifen: 10 % mehr Grip; der Luftdruck ist einstellbar.', 'Almost a race tyre: 10 % more grip; the pressure is adjustable.'),
            mul: { grip: 1.1 },
            tune: [{ id: 'pressure', name: n('Luftdruck', 'Pressure'), unit: 'bar', min: 1.5, max: 2.6, step: 0.05, value: 2, stock: 2 }]
          }
        ]
      },
      {
        id: 'width',
        name: n('Breite', 'Width'),
        parts: [
          stock('Die Reifenbreite ab Werk.', 'The factory tyre width.'),
          {
            id: 'rear',
            name: n('Hinten +20 mm', 'Rear +20 mm'),
            text: n('Breitere Hinterreifen: mehr Halt am Heck, das Auto schiebt eher über die Vorderachse.', 'Wider rear tyres: more hold at the tail, the car pushes its nose sooner.'),
            mul: { gripRear: 1.03 },
          },
          {
            id: 'all',
            name: n('Rundum +20 mm', 'All round +20 mm'),
            text: n('Breitere Reifen an beiden Achsen: mehr Grip, gleiche Balance.', 'Wider tyres on both axles: more grip, the same balance.'),
            mul: { gripFront: 1.03, gripRear: 1.03 }
          }
        ]
      }
    ]
  },
  {
    id: 'wheels',
    icon: 8,
    name: n('Räder', 'Wheels'),
    view: 'side',
    slots: [
      {
        id: 'rim',
        name: n('Felge', 'Rim'),
        pick: true,
        parts: [
          { id: 'stock', name: n('Serie', 'Stock'), text: n('Die Räder des Modells.', 'The model’s own wheels.') },
          only('black-five', 'Fünfstern schwarz', 'Black five', 'Schwarze Fünfspeiche mit breiten Speichenfüßen.', 'A black five-spoke with broad spoke feet.', { rim: 'black-five' }),
          only('triple-split', 'Dreifach geteilt', 'Triple split', 'Drei Doppelspeichen in Silber, verschraubter Außenring.', 'Three twin spokes in silver, a bolted outer ring.', { rim: 'triple-split' }),
          only('gt-sweep', 'GT-Schwung', 'GT sweep', 'Sieben geschwungene Speichen in warmem Gold.', 'Seven swept spokes in warm gold.', { rim: 'gt-sweep' }),
          only('five', 'Fünfspeiche', 'Five-spoke', 'Fünf kräftige Speichen.', 'Five strong spokes.', { rim: 'five' }),
          only('six', 'Sechsspeiche', 'Six-spoke', 'Sechs Speichen, der Rallye-Klassiker.', 'Six spokes, the rally classic.', { rim: 'six' }),
          only('multi', 'Vielspeiche', 'Multi-spoke', 'Viele dünne Speichen.', 'Many thin spokes.', { rim: 'multi' }),
          only('mesh', 'Kreuzspeiche', 'Mesh', 'Gekreuzte Speichen wie am Tourenwagen.', 'Crossed spokes as on a touring car.', { rim: 'mesh' }),
          only('deep', 'Tiefbett', 'Deep dish', 'Kurzer Stern weit innen, breites Felgenbett.', 'A short star set far in, a wide barrel.', { rim: 'deep' }),
          only('turbine', 'Turbine', 'Turbine', 'Schräge Schaufeln rundum.', 'Slanted blades all round.', { rim: 'turbine' })
        ]
      },
      {
        id: 'brake',
        name: n('Bremsoptik', 'Brake look'),
        pick: true,
        parts: [
          { id: 'stock', name: n('Serie', 'Stock'), text: n('Die Bremse des Modells.', 'The model’s own brake.') },
          only('disc', 'Lochscheibe', 'Drilled disc', 'Gelochte Scheibe ohne sichtbaren Sattel.', 'A drilled disc without a caliper on show.', { brake: 'disc' }),
          only('normal', 'Sattel', 'Caliper', 'Gelochte Scheibe mit kompaktem Sattel.', 'A drilled disc with a compact caliper.', { brake: 'normal' }),
          only('large', 'Großer Sattel', 'Big caliper', 'Gelochte Scheibe mit großem Sattel.', 'A drilled disc with a big caliper.', { brake: 'large' })
        ]
      },
      {
        id: 'spacers',
        name: n('Distanzscheiben', 'Spacers'),
        parts: [
          { id: 'stock', name: n('Ohne', 'None'), text: n('Die Felgen des Modells, Einpresstiefe ab Werk.', 'The model’s own wheels at the factory offset.') },
          {
            id: 's10',
            name: n('10 mm je Rad', '10 mm a wheel'),
            text: n('Spur 20 mm breiter: etwas weniger Wanken.', 'Track 20 mm wider: a little less roll.'),
            add: { spacer: 0.01 }
          },
          {
            id: 's20',
            name: n('20 mm je Rad', '20 mm a wheel'),
            text: n('Spur 40 mm breiter: die Räder stehen bündig, weniger Wanken.', 'Track 40 mm wider: the wheels sit flush, less roll.'),
            add: { spacer: 0.02 }
          }
        ]
      }
    ]
  },
  {
    id: 'weight',
    icon: 9,
    name: n('Gewicht', 'Weight'),
    view: 'side',
    slots: [
      {
        id: 'weight',
        name: n('Erleichterung', 'Weight reduction'),
        parts: [
          stock('Volle Ausstattung.', 'The full interior.'),
          {
            id: 'strip1',
            name: n('Innenraum aus\u00adgeräumt', 'Stripped interior'),
            text: n('Rückbank, Teppich und Dämmung raus: 45 kg leichter.', 'Rear seats, carpet and sound deadening out: 45 kg lighter.'),
            add: { mass: -45, front: 0.005 }
          },
          {
            id: 'strip2',
            name: n('Komplett leer', 'Full strip'),
            text: n('Nur Schalensitz und Käfig, leichte Scheiben: 110 kg leichter.', 'Just a bucket seat and a cage, light windows: 110 kg lighter.'),
            add: { mass: -110, front: 0.012 }
          }
        ]
      }
    ]
  },
  {
    id: 'body',
    icon: 10,
    name: n('Karosserie', 'Body'),
    view: 'three',
    slots: [
      {
        id: 'body',
        name: n('Kotflügel', 'Arches'),
        parts: [
          stock('Die Karosserie des Modells.', 'The model’s own body.'),
          {
            id: 'wide',
            name: n('Breitbau', 'Wide arches'),
            text: n('Glatte Verbreiterungen im Lack des Autos, Spur 150 mm breiter: deutlich weniger Wanken, das Auto braucht mehr Platz.', 'Smooth moulded arches, track 150 mm wider: clearly less roll, the car needs more room.'),
            set: { wide: true },
            look: { flare: 'club' }, // shown with the Club flare unless another one is picked below
            add: { spacer: 0.075 }
          }
        ]
      },
      {
        id: 'flare',
        name: n('Radläufe', 'Arches'),
        pick: true,
        parts: [
          { id: 'stock', name: n('Serie', 'Stock'), text: n('Wie ab Werk.', 'As it left the factory.') },
          only('street', 'Street', 'Street', 'Schmale glatte Verbreiterung im Wagenlack.', 'A slim smooth flare in the car’s paint.', { flare: 'street' }),
          only('club', 'Club', 'Club', 'Mittlere glatte Verbreiterung im Wagenlack.', 'A medium smooth flare in the car’s paint.', { flare: 'club' }),
          only('track', 'Track', 'Track', 'Breite glatte Verbreiterung im Wagenlack.', 'A wide smooth flare in the car’s paint.', { flare: 'track' })
        ]
      },
      {
        id: 'lip',
        name: n('Front­lippe', 'Front lip'),
        pick: true,
        parts: [
          { id: 'stock', name: n('Ohne', 'None'), text: n('Die Stoßstange des Modells.', 'The model’s own bumper.') },
          only('street', 'Street', 'Street', 'Flache Lippe unter der Stoßstange.', 'A flat lip under the bumper.', { lip: 'street' }),
          only('club', 'Club', 'Club', 'Tiefere Lippe mit Kanten.', 'A deeper lip with edges.', { lip: 'club' }),
          only('track', 'Track', 'Track', 'Rennlippe mit Splitter.', 'A race lip with a splitter.', { lip: 'track' })
        ]
      },
      {
        id: 'skirt',
        name: n('Schweller', 'Skirts'),
        pick: true,
        parts: [
          { id: 'stock', name: n('Ohne', 'None'), text: n('Die Schweller des Modells.', 'The model’s own sills.') },
          only('street', 'Street', 'Street', 'Schmale Schwellerleiste.', 'A slim skirt.', { skirt: 'street' }),
          only('club', 'Club', 'Club', 'Kräftigere Schwellerleiste.', 'A stronger skirt.', { skirt: 'club' }),
          only('track', 'Track', 'Track', 'Tiefe Rennschweller.', 'Deep race skirts.', { skirt: 'track' })
        ]
      },
      {
        id: 'rear',
        name: n('Heck­schürze', 'Rear apron'),
        pick: true,
        parts: [
          { id: 'stock', name: n('Ohne', 'None'), text: n('Das Heck des Modells.', 'The model’s own tail.') },
          only('street', 'Street', 'Street', 'Flache Schürze unter der Heckstoßstange.', 'A flat apron under the rear bumper.', { rear: 'street' }),
          only('club', 'Club', 'Club', 'Tiefere Schürze.', 'A deeper apron.', { rear: 'club' }),
          only('track', 'Track', 'Track', 'Rennschürze.', 'A race apron.', { rear: 'track' })
        ]
      },
      {
        id: 'diffuser',
        name: n('Diffusor', 'Diffuser'),
        pick: true,
        parts: [
          { id: 'stock', name: n('Ohne', 'None'), text: n('Das Heck des Modells.', 'The model’s own tail.') },
          only('street', 'Street', 'Street', 'Drei Finnen.', 'Three fins.', { diffuser: 'street' }),
          only('club', 'Club', 'Club', 'Fünf Finnen.', 'Five fins.', { diffuser: 'club' }),
          only('track', 'Track', 'Track', 'Sieben Finnen.', 'Seven fins.', { diffuser: 'track' })
        ]
      },
      {
        id: 'wing',
        name: n('Heck­flügel', 'Rear wing'),
        pick: true,
        parts: [
          { id: 'stock', name: n('Serie', 'Stock'), text: n('Das Heck des Modells; sein eigener Flügel bleibt.', 'The model’s own tail; its own wing stays.') },
          only('flush', 'Abrisskante', 'Flush lip', 'Kleine bündige Lippe auf dem Heckdeckel.', 'A small flush lip on the boot lid.', { wing: 'flush' }),
          only('ducktail', 'Enten­bürzel', 'Ducktail', 'Eine Abrisskante, die aus dem Heckdeckel wächst.', 'A lip that grows out of the boot lid.', { wing: 'ducktail' }),
          only('sport', 'Sportflügel', 'Sport wing', 'Ein mittlerer Flügel auf kurzen Stützen.', 'A medium wing on short stands.', { wing: 'sport' }),
          only('bridge', 'Brückenflügel', 'Bridge wing', 'Ein großer geschwungener Flügel.', 'A big curved wing.', { wing: 'bridge' }),
          only('gt', 'GT-Flügel', 'GT wing', 'Ein großer Flügel mit Endplatten.', 'A big wing with end plates.', { wing: 'gt' }),
          only('swan', 'Schwanenhals', 'Swan neck', 'Ein großer Flügel, von oben gehalten.', 'A big wing, held from above.', { wing: 'swan' })
        ]
      }
    ]
  },
  {
    id: 'lights',
    icon: 16,
    name: n('Licht', 'Lights'),
    view: 'low',
    slots: [
      {
        id: 'glow',
        name: n('Unterboden­licht', 'Underglow'),
        pick: true,
        parts: [
          { id: 'stock', name: n('Aus', 'Off'), text: n('Kein Licht unter dem Auto.', 'No light under the car.') },
          ...[
            ['white', 'Weiß', 'White'],
            ['blue', 'Blau', 'Blue'],
            ['cyan', 'Türkis', 'Cyan'],
            ['green', 'Grün', 'Green'],
            ['pink', 'Pink', 'Pink'],
            ['purple', 'Violett', 'Purple'],
            ['red', 'Rot', 'Red'],
            ['amber', 'Orange', 'Amber']
          ].map(([id, de, en]) => only(id, de, en, 'Leuchtröhren unter den Schwellern: ein Lichtschein auf der Straße.', 'Light tubes under the sills: a pool of light on the road.', { glow: id }))
        ]
      }
    ]
  }
];
