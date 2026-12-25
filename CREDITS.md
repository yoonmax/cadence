# Credits and licenses

The code is MIT licensed. The music, recordings and typeface below belong to the people named here and keep their own terms.

## Popular songs

The arrangements were released by the people named here through MuseScore, and reached this project through [PDMX](https://zenodo.org/records/15571083), a collection of public domain scores by Phillip Long, Zachary Novack, Taylor Berg-Kirkpatrick and Julian McAuley ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).

| Song | Composer | Arrangement | License of the arrangement |
| --- | --- | --- | --- |
| I Got Rhythm, 1930 | George Gershwin | [MuseScore 2152561](https://musescore.com/user/156062/scores/2152561), mateh | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Mack the Knife, 1928 | Kurt Weill | [MuseScore 5645249](https://musescore.com/user/32667551/scores/5645249), HorstPauly | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Stardust, 1927 | Hoagy Carmichael | [MuseScore 5969469](https://musescore.com/user/34133357/scores/5969469), Slowpoke | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Ain’t She Sweet, 1927 | Milton Ager | [MuseScore 5354712](https://musescore.com/user/30613796/scores/5354712), jens.dietrich | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Carol of the Bells, 1916 | Mykola Leontovych | [MuseScore 6246322](https://musescore.com/user/32235377/scores/6246322), scott86 | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Danny Boy | Traditional | [MuseScore 5932938](https://musescore.com/user/7137131/scores/5932938), SummerOf1353 | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Bella Ciao | Traditional | [MuseScore 5908243](https://musescore.com/user/33815594/scores/5908243), El Piano Master | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| La Cumparsita, 1916 | Gerardo Matos Rodríguez | [MuseScore 5893007](https://musescore.com/user/30979754/scores/5893007), Pablo Moro | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Daisy Bell, 1892 | Harry Dacre | [MuseScore 867626](https://musescore.com/user/1437271/scores/867626), wrd999 | Public domain |
| Greensleeves, 1580 | Traditional | [MuseScore 1951286](https://musescore.com/user/3685351/scores/1951286), Lonliness | Public domain |

The songs themselves were published before 1931 or are traditional, so they are in the public domain in the United States. I Got Rhythm, Mack the Knife, Stardust and Ain’t She Sweet are still protected in some other countries, where the term runs from the authors’ deaths.

Changes made: passages were chosen, repeated, doubled or transposed (see [`tools/songs.py`](tools/songs.py)), tempo, dynamics and pedaling were added, and the notes were arranged for four keys.

## Piano classics

All nine pieces are in the public domain. The note data comes from editions published by the [Mutopia Project](https://www.mutopiaproject.org); the MIDI files are in [`tools/scores`](tools/scores).

| Piece | Composer | Edition | License |
| --- | --- | --- | --- |
| Für Elise, WoO 59 | Ludwig van Beethoven | [Mutopia 931](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=931), Stelios Samelis | Public domain |
| Clair de lune, from Suite bergamasque | Claude Debussy | [Mutopia 1778](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1778), Keith OHara | Public domain |
| Ode to Joy, from Symphony No. 9 | Ludwig van Beethoven | [Mutopia 528](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=528), Peter Chubb | Public domain |
| Canon in D | Johann Pachelbel | [Mutopia 2047](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2047), Michael Fischer v. Mollard | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Moonlight Sonata, first movement | Ludwig van Beethoven | [Mutopia 276](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=276), Stewart Holmes | [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/) |
| Rondo alla Turca, from Sonata K. 331 | Wolfgang Amadeus Mozart | [Mutopia 108](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=108), Rune Zedeler and Chris Sawer | Public domain |
| In the Hall of the Mountain King, from Peer Gynt Suite No. 1 | Edvard Grieg | [Mutopia 1888](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1888), Coyau | Public domain |
| The Entertainer | Scott Joplin | [Mutopia 263](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=263), Chris Sawer | Public domain |
| Nocturne, Op. 9 No. 2 | Frédéric Chopin | [Mutopia 1590](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1590), Renato Biolcati Rinaldi | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |

Changes made: some pieces are excerpted and repeats are omitted (each song's `extent` says which bars are used). Tempo, dynamics and pedaling were added, melodies were separated from their accompaniment, and the notes were arranged for four keys.

**Share-alike:** everything in `public/audio/moonlight` and `tools/scores` that derives from the Moonlight Sonata edition is offered under CC BY-SA 2.5. Everything in `public/audio/nocturne` and `tools/scores` that derives from the Nocturne edition is offered under CC BY-SA 3.0.

## Piano

[Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm, a Yamaha C5 recorded at sixteen velocities. [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

Changes made: samples were retuned, trimmed, layered and mixed into the files under `public/audio`. The interface sounds are cut from the same library's key-release, pedal and string-resonance recordings. The room reverb is generated by `tools/piano.py`.

## Typeface

[Outfit](https://github.com/Outfitio/Outfit-Fonts), copyright 2021 The Outfit Project Authors, [SIL Open Font License 1.1](https://openfontlicense.org), served through [Fontsource](https://fontsource.org).
