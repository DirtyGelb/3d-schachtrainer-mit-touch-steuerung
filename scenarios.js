/* Übungen: je Stufe fünf Stellungen.
   mate: n  -> jeder Weg zum Matt in n Zügen zählt
   sol      -> nur diese Züge zählen (UCI) */
window.SCENARIOS = [
  { level: 0, title: 'Freie Beute', goal: 'Die schwarze Dame steht ungedeckt. Schlage sie.', fen: '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', sol: ['d1d5'], hint: 'Türme ziehen gerade, so weit der Weg frei ist.' },
  { level: 0, title: 'Die Grundreihe', goal: 'Setze in einem Zug matt.', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', mate: 1, hint: 'Der König ist hinter seinen eigenen Bauern eingesperrt.' },
  { level: 0, title: 'Krönung', goal: 'Verwandle den Bauern in die stärkste Figur.', fen: '8/4P1k1/8/8/8/8/8/4K3 w - - 0 1', sol: ['e7e8q'], hint: 'Ein Bauer auf der letzten Reihe wird umgewandelt.' },
  { level: 0, title: 'Springergabel', goal: 'Greife König und Turm gleichzeitig an.', fen: 'r3k3/8/8/3N4/8/8/4P3/4K3 w - - 0 1', sol: ['d5c7'], hint: 'Der Springer springt zwei Felder gerade und eines zur Seite.' },
  { level: 0, title: 'Die Rochade', goal: 'Bringe deinen König mit der kurzen Rochade in Sicherheit.', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', sol: ['e1g1'], hint: 'Tippe den König an und ziehe ihn zwei Felder Richtung Turm.' },

  { level: 1, title: 'Schäfermatt', goal: 'Weiß setzt in einem Zug matt.', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', mate: 1, hint: 'Ein Feld neben dem König wird nur von ihm selbst gedeckt.' },
  { level: 1, title: 'Der Spieß', goal: 'Gib Schach und erobere die Dame dahinter.', fen: '4q3/8/8/4k3/8/8/8/R5K1 w - - 0 1', sol: ['a1e1'], hint: 'König und Dame stehen auf derselben Linie.' },
  { level: 1, title: 'Die Fesselung', goal: 'Feßle die Dame an ihren König.', fen: '4k3/4q3/8/8/8/8/3K3P/R7 w - - 0 1', sol: ['a1e1'], hint: 'Dein Turm braucht Deckung durch den eigenen König.' },
  { level: 1, title: 'En passant', goal: 'Schwarz zog gerade d7–d5. Schlage im Vorbeigehen.', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', sol: ['e5d6'], hint: 'Dein Bauer zieht schräg auf das übersprungene Feld.' },
  { level: 1, title: 'Narrenmatt', goal: 'Schwarz am Zug: Bestrafe die offene Königsstellung.', fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', mate: 1, hint: 'Die Diagonale zum weißen König ist offen.' },

  { level: 2, title: 'Ersticktes Matt', goal: 'Matt in zwei Zügen.', fen: '5r1k/6pp/7N/8/2Q5/8/8/6K1 w - - 0 1', mate: 2, hint: 'Ein Damenopfer nimmt dem König das letzte Feld.' },
  { level: 2, title: 'Sturm auf die Grundreihe', goal: 'Matt in zwei Zügen.', fen: '3r2k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1', mate: 2, hint: 'Zwei Schwerfiguren gegen einen Verteidiger.' },
  { level: 2, title: 'Bauerngabel', goal: 'Gewinne mit dem kleinsten Krieger eine Figur.', fen: '4k3/8/8/2n1b3/8/2P5/3P4/R3K3 w - - 0 1', sol: ['d2d4'], hint: 'Ein Bauer kann zwei Figuren zugleich angreifen.' },
  { level: 2, title: 'Abzugsschach', goal: 'Räume die Linie und erobere die Dame.', fen: '4k3/8/q7/8/4B3/8/8/4R1K1 w - - 0 1', sol: ['e4d3', 'e4b7'], hint: 'Zieht der Läufer, gibt der Turm Schach.' },
  { level: 2, title: 'Das Ross greift an', goal: 'Schwarz am Zug: Gewinne die Dame mit einer Gabel.', fen: '4k3/8/8/8/3n4/Q7/7P/4K3 b - - 0 1', sol: ['d4c2'], hint: 'Suche das Feld, das König und Dame zugleich trifft.' },

  { level: 3, title: 'Legendäre Falle', goal: 'Matt in zwei Zügen.', fen: 'r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1', mate: 2, hint: 'Ein Springer öffnet mit Schach die Stellung.' },
  { level: 3, title: 'Opernpartie', goal: 'Morphys berühmter Schluss: Matt in zwei Zügen.', fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16', mate: 2, hint: 'Die Dame opfert sich auf der Grundreihe.' },
  { level: 3, title: 'Anastasias Matt', goal: 'Matt in zwei Zügen.', fen: '5r1k/4Nppp/8/7Q/8/4R3/5PPP/6K1 w - - 0 1', mate: 2, hint: 'Die h-Linie muss geöffnet werden.' },
  { level: 3, title: 'Bodens Kreuzfeuer', goal: 'Matt in zwei Zügen mit dem Läuferpaar.', fen: '2kr1b1r/pp1n1ppp/2p1pq2/8/3P1B2/5Q2/PPP1BPPP/R4RK1 w - - 0 1', mate: 2, hint: 'Opfere die Dame auf c6.' },
  { level: 3, title: 'Der lange Atem', goal: 'Matt in drei Zügen.', fen: 'r5rk/5p1p/5R2/4B3/8/8/7P/7K w - - 0 1', mate: 3, hint: 'Ein stiller Turmzug stellt Schwarz vor unlösbare Aufgaben.' }
];
