"""Arrangements of popular songs whose words and music are out of copyright in the United States."""
from dataclasses import replace

import score
from score import skyline, splice


def load(path):
    """Read a score, keeping one of any note written twice at the same moment."""
    best = {}
    for n in score.load(path):
        key = (n.track, round(n.beat, 3), n.midi)
        if key not in best or n.dur > best[key].dur:
            best[key] = n
    return sorted(best.values(), key=lambda n: (n.beat, n.midi))


def mark(notes, role):
    for n in notes:
        n.role = role
    return notes


def grid(start, stop, step):
    out, b = [], start
    while b < stop - 1e-6:
        out.append(round(b, 4))
        b += step
    return out


def sing(right, thick=1, reach=12, overlap=0.13):
    """The top line with up to `thick` notes under it for the player; the rest of the hand accompanies."""
    top, under, rest = skyline(right, reach=reach, overlap=overlap)
    chords = {}
    for n in under:
        chords.setdefault(round(n.beat, 3), []).append(n)
    kept = []
    for chord in chords.values():
        chord.sort(key=lambda n: -n.midi)
        kept += chord[:thick]
        rest += chord[thick:]
    return mark(top, "melody") + mark(kept, "companion"), mark(rest, "inner")


def low(notes, ceiling):
    for n in notes:
        n.role = "bass" if n.midi <= ceiling else "inner"
    return notes


def octaves(melody, start, stop):
    """Double the tune an octave higher between two beats."""
    out = [n for n in melody if not start <= n.beat < stop]
    for n in melody:
        if start <= n.beat < stop and n.role == "melody":
            out += [replace(n, midi=n.midi + 12), replace(n, role="companion")]
    return out


def answer(melody, others, start, stop, wait=0.9, clear=0.4):
    """Hand the player the accompaniment notes that fall while the tune is holding or resting."""
    onsets = sorted({n.beat for n in melody})
    given, kept, used = [], [], set()
    for n in sorted(others, key=lambda n: (n.beat, -n.midi)):
        before = max((b for b in onsets if b <= n.beat + 0.02), default=-9)
        after = min((b for b in onsets if b > n.beat + 0.02), default=1e9)
        spot = round(n.beat, 2)
        if start <= n.beat < stop and n.beat - before >= wait and after - n.beat >= clear and spot not in used:
            used.add(spot)
            n.role = "companion"
            given.append(n)
        else:
            kept.append(n)
    return melody + given, kept


def finish(notes, total, ring=2.0):
    for n in notes:
        if n.beat + n.dur >= total - 0.15:
            n.dur = total + ring - n.beat
    return notes


def i_got_rhythm(root):
    notes, total = splice(load(f"{root}/i_got_rhythm.mid"), [(0, 108), (4, 108)])
    melody, inner = sing([n for n in notes if n.track == 0])
    left = low([n for n in notes if n.track == 1], 60)
    melody = octaves(melody, 108, 140)
    pedal = []
    for b in grid(0, total - 4, 2):
        pedal += [(b, True), (b + 0.8, False)]
    pedal.append((total - 4, True))
    finish(melody + inner + left, total)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=pedal,
        bpm=172, shape=[(0, 0.96), (4, 1), (104, 1), (107, 0.97), (109, 1.02), (200, 1.02), (206, 0.92), (total, 0.8)],
        breath=0.008, phrase_len=16.0,
        dynamics=[(0, 72), (4, 62), (34, 68), (36, 72), (64, 76), (68, 68), (100, 82), (106, 84), (108, 78), (140, 74), (168, 84), (172, 80), (200, 94), (total, 98)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.2,
        levels=dict(easy=dict(gap=0.72, stars=2, glide=False), normal=dict(gap=0.4, chord=3, chord_gap=0.5, stars=4),
                    hard=dict(gap=0.17, chord=2, chord_gap=0.34, stars=7)),
        preview=(4, 36), resolve=(34, 46, 53, 58, 62, 65, 70),
    )


def mack_the_knife(root):
    # Four verses, the last two each a step higher, with the player answering the tune from the second verse on.
    verse = 64
    source = load(f"{root}/mack_the_knife.mid")
    melody, others = [], []
    for k, up in enumerate((0, 0, 1, 2)):
        part, _ = splice(source, [(0, verse)] if k == 0 else [(verse, 2 * verse)])
        tune = [n for n in part if n.track == 0]
        sung = {(round(n.beat, 2), n.midi) for n in tune}
        for n in part:
            if n.track == 1 and (round(n.beat, 2), n.midi) in sung:
                continue
            m = replace(n, beat=n.beat + k * verse, midi=n.midi + up)
            m.role = {0: "melody", 1: "inner", 2: "bass"}[n.track]
            (melody if n.track == 0 else others).append(m)
    total = 4 * verse
    # Offbeat chords stay short; the bass and the tune carry the line.
    for n in others:
        n.dur = min(n.dur, 0.5 if n.role == "inner" else 1.5)
    melody = octaves(melody, verse, 2 * verse)
    melody = octaves(melody, 3 * verse, total)
    chords = [n for n in others if n.role == "inner"]
    bass = [n for n in others if n.role == "bass"]
    on = [n for n in chords if round(n.beat) % 2 == 1]
    off = [n for n in chords if round(n.beat) % 2 != 1]
    melody, on = answer(melody, on, verse, total)
    others = bass + on + off
    for n in melody + others:
        if n.beat >= total - 4:
            n.dur = total + 2 - n.beat
    return dict(
        notes=melody + others, melody=melody, total=total, pedal=[(0, False), (total - 4, True)],
        bpm=160, shape=[(0, 0.95), (6, 1), (verse * 2, 1.01), (verse * 3, 1.03), (total - 12, 1.0), (total - 5, 0.88), (total, 0.74)],
        breath=0.01, phrase_len=16.0,
        dynamics=[(0, 58), (30, 64), (62, 58), (64, 66), (96, 74), (126, 66), (128, 72), (160, 82), (190, 76), (192, 86), (224, 98), (total - 8, 92), (total, 84)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.25,
        levels=dict(easy=dict(gap=0.84, stars=1, glide=False), normal=dict(gap=0.42, chord=3, chord_gap=0.5, stars=4),
                    hard=dict(gap=0.17, chord=2, chord_gap=0.34, stars=6)),
        preview=(64, 96), resolve=(38, 50, 57, 62, 66, 69, 74),
    )


def stardust(root):
    # The whole refrain, with the bar that leads into it.
    notes, total = splice(load(f"{root}/stardust.mid"), [(76, 208)])
    melody, inner = sing([n for n in notes if n.track == 0], overlap=0.3)
    left = low([n for n in notes if n.track == 1], 52)
    melody, left = answer(melody, left, 4, total - 5, wait=1.4, clear=0.9)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=grid(0, total, 2),
        bpm=80, shape=[(0, 0.84), (3, 0.92), (5, 1), (32, 1), (36, 0.95), (38, 1.02), (64, 1), (67, 0.88), (70, 1.02), (98, 1), (102, 0.88), (106, 1),
                       (118, 0.98), (126, 0.84), (total, 0.62)],
        breath=0.05, phrase_len=8.0,
        dynamics=[(0, 50), (4, 58), (12, 66), (20, 60), (28, 66), (36, 58), (48, 68), (60, 62), (66, 52), (72, 62), (80, 72), (92, 64), (104, 58), (112, 74),
                  (120, 66), (total, 44)],
        bar=4, offset=0, pulse=1, phrase=4, pickup=1.5,
        levels=dict(easy=dict(gap=0.9, stars=2, glide=False), normal=dict(gap=0.45, chord=3, chord_gap=0.6, stars=4),
                    hard=dict(gap=0.2, chord=2, chord_gap=0.42, stars=6)),
        preview=(2.5, 20), resolve=(36, 48, 55, 59, 64, 67, 74),
    )


def aint_she_sweet(root):
    # Two choruses' worth of the refrain, closing on the tune's last cadence.
    notes, total = splice(load(f"{root}/aint_she_sweet.mid"), [(0, 160), (96, 126)])
    melody, inner = sing([n for n in notes if n.track == 1])
    left = low([n for n in notes if n.track == 2], 50)
    finish(melody + inner + left, total, 3)
    pedal = []
    for b in grid(0, total - 2, 2):
        pedal += [(b, True), (b + 0.8, False)]
    pedal.append((total - 1, True))
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=pedal,
        bpm=156, shape=[(0, 0.96), (4, 1), (126, 1), (128, 0.98), (160, 1.02), (180, 1), (186, 0.88), (total, 0.76)],
        breath=0.01, phrase_len=16.0,
        dynamics=[(0, 64), (30, 70), (32, 60), (60, 72), (64, 78), (94, 72), (96, 66), (126, 78), (128, 84), (158, 80), (160, 74), (180, 90), (total, 88)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.2,
        levels=dict(easy=dict(gap=0.76, stars=1, glide=False), normal=dict(gap=0.38, chord=3, chord_gap=0.5, stars=3),
                    hard=dict(gap=0.18, chord=2, chord_gap=0.36, stars=6)),
        preview=(0, 30), resolve=(36, 48, 55, 60, 64, 69, 72),
    )


def carol_of_the_bells(root):
    # The bells high above the tune, then the arrangement's second half through to its close.
    seg = [(0, 96), (240, 495)]
    notes, total = splice(load(f"{root}/carol_of_the_bells.mid"), seg)
    at = lambda b: b - 144
    melody, inner = sing([n for n in notes if n.track == 0])
    left = low([n for n in notes if n.track == 1], 50)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=grid(0, at(486), 3) + [at(486)],
        bpm=176, shape=[(0, 0.92), (12, 1), (90, 1), (95, 0.95), (98, 1), (at(294), 1.01), (at(360), 1.03), (at(408), 1.05), (at(452), 1.02), (at(456), 0.98),
                        (at(480), 0.92), (at(488), 0.72), (total, 0.5)],
        breath=0.012, phrase_len=12.0,
        dynamics=[(0, 42), (24, 50), (47, 58), (60, 72), (72, 74), (84, 60), (95, 48), (96, 56), (at(262), 64), (at(264), 76), (at(298), 84), (at(300), 66),
                  (at(336), 84), (at(360), 78), (at(383), 96), (at(408), 100), (at(431), 90), (at(432), 78), (at(455), 92), (at(456), 70), (at(480), 52), (total, 36)],
        bar=3, offset=0, pulse=1, phrase=6, pickup=0, contour=0.2,
        levels=dict(easy=dict(gap=0.62, stars=2, glide=False), normal=dict(gap=0.33, chord=4, chord_gap=0.5, stars=5),
                    hard=dict(gap=0.165, chord=3, chord_gap=0.33, stars=9)),
        preview=(48, 84), resolve=(31, 43, 50, 55, 58, 62, 67),
    )


def danny_boy(root):
    notes, total = splice(load(f"{root}/danny_boy.mid"), [(2, 120)])
    at = lambda b: b - 2
    melody, inner = sing([n for n in notes if n.track == 0], overlap=0.2)
    left = low([n for n in notes if n.track == 1], 50)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=[0] + grid(1, total, 1),
        bpm=72, shape=[(0, 0.82), (2, 0.96), (at(32), 1), (at(34.5), 0.86), (at(37), 1), (at(58), 1), (at(61), 0.86), (at(65), 0.96), (at(81), 0.86), (at(84), 1),
                       (at(98), 1.02), (at(100.5), 0.84), (at(104), 0.98), (at(112), 0.84), (total, 0.62)],
        breath=0.05, phrase_len=8.0,
        dynamics=[(0, 46), (at(5), 56), (at(9), 50), (at(20), 60), (at(33), 50), (at(43), 66), (at(50), 60), (at(60), 78), (at(66), 60), (at(74), 48), (at(80), 54),
                  (at(92), 72), (at(99), 82), (at(101), 90), (at(107), 66), (at(112), 58), (total, 42)],
        bar=4, offset=1, pulse=1, phrase=4, pickup=0.5,
        levels=dict(easy=dict(gap=0.92, stars=1, glide=False), normal=dict(gap=0.42, chord=3, chord_gap=0.6, stars=3),
                    hard=dict(gap=0.2, chord=2, chord_gap=0.4, stars=5)),
        preview=(0.5, 17.4), resolve=(41, 53, 60, 65, 69, 72, 77),
    )


def bella_ciao(root):
    # Only the song's own verses: the arranger's new interludes are left out.
    seg = [(18, 80), (112, 180), (212, 248)]
    notes, total = splice(load(f"{root}/bella_ciao.mid"), seg)
    right = [n for n in notes if n.track == 0]
    melody, inner = sing(right)
    left = low([n for n in notes if n.track == 1], 50)
    finish([n for n in melody + inner + left if n.beat >= total - 4], total, 1)
    pedal = []
    for b in grid(2, total - 4, 2):
        pedal += [(b, True), (b + 1.2, False)]
    pedal.append((total - 4, True))
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=pedal,
        bpm=134, shape=[(0, 0.9), (3, 1), (60, 0.98), (64, 1), (92, 0.99), (96, 0.96), (100, 1.02), (128, 1.03), (156, 1.0), (162, 0.88), (total, 0.76)],
        breath=0.012, phrase_len=16.0,
        dynamics=[(0, 56), (16, 64), (30, 58), (34, 66), (48, 78), (60, 68), (64, 72), (80, 84), (92, 70), (98, 82), (114, 98), (126, 88), (132, 88), (148, 102), (total, 92)],
        bar=4, offset=2, pulse=1, phrase=8, pickup=1.5, contour=0.25,
        levels=dict(easy=dict(gap=0.8, stars=2, glide=False), normal=dict(gap=0.4, chord=3, chord_gap=0.5, stars=4),
                    hard=dict(gap=0.2, chord=2, chord_gap=0.4, stars=7)),
        preview=(32.5, 62), resolve=(40, 52, 59, 64, 67, 71, 76),
    )


def la_cumparsita(root):
    notes, total = splice(load(f"{root}/la_cumparsita.mid"), [(0, 126)])
    melody, inner = sing([n for n in notes if n.track == 0])
    left = low([n for n in notes if n.track == 1], 50)
    finish(melody + inner + left, total, 1)
    pedal = []
    for b in grid(0, 124, 1):
        pedal += [(b, True), (b + 0.42, False)]
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=pedal,
        bpm=60, shape=[(0, 0.96), (4, 1), (30, 1), (32, 0.95), (34, 1), (62, 0.96), (64, 0.9), (68, 0.96), (94, 0.96), (96, 0.98), (120, 1), (123.5, 0.86), (total, 0.86)],
        breath=0.02, phrase_len=8.0,
        dynamics=[(0, 70), (6, 78), (16, 66), (30, 80), (32, 86), (44, 72), (48, 88), (62, 74), (64, 60), (72, 56), (80, 64), (94, 60), (96, 72), (108, 78), (122, 90),
                  (124, 78), (124.6, 98), (total, 98)],
        bar=2, offset=0, pulse=1, phrase=4, pickup=0, contour=0.25,
        levels=dict(easy=dict(gap=0.86, stars=2, glide=False), normal=dict(gap=0.42, chord=2, chord_gap=0.6, stars=5),
                    hard=dict(gap=0.19, chord=2, chord_gap=0.42, stars=9)),
        preview=(0.5, 15.9), resolve=(31, 43, 50, 55, 58, 62, 67),
    )


def daisy_bell(root):
    # Introduction, the famous refrain twice, and the closing bars.
    notes, total = splice(load(f"{root}/daisy_bell.mid"), [(0, 24), (120, 334)])
    melody, inner = sing([n for n in notes if n.track == 0])
    left = low([n for n in notes if n.track == 1], 50)
    melody = octaves(melody, 120, 214)
    melody, left = answer(melody, left, 24, 120)
    finish(melody + inner + left, total, 3)
    pedal = []
    for b in grid(0, total - 3, 3):
        pedal += [(b, True), (b + 2.4, False)]
    pedal.append((total - 1, True))
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=pedal,
        bpm=164, shape=[(0, 0.96), (4, 1), (21, 0.92), (26, 1), (114, 1), (119, 0.94), (122, 1.03), (210, 1.02), (216, 0.98), (230, 0.92), (total, 0.72)],
        breath=0.015, phrase_len=12.0,
        dynamics=[(0, 74), (20, 72), (24, 58), (48, 66), (70, 60), (96, 72), (118, 66), (120, 76), (144, 84), (168, 78), (200, 94), (216, 84), (total, 90)],
        bar=3, offset=0, pulse=1, phrase=12, pickup=0, contour=0.25,
        levels=dict(easy=dict(gap=0.7, stars=1, glide=False), normal=dict(gap=0.36, chord=4, chord_gap=0.5, stars=3),
                    hard=dict(gap=0.17, chord=3, chord_gap=0.36, stars=6)),
        preview=(24, 71), resolve=(31, 43, 50, 55, 59, 62, 67),
    )


def greensleeves(root):
    notes, total = splice(load(f"{root}/greensleeves.mid"), [(2, 147)])
    melody, inner = sing([n for n in notes if n.track == 0])
    left = low([n for n in notes if n.track == 1], 50)
    melody, left = answer(melody, left, 47, total - 3)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=[0] + grid(1, total, 3),
        bpm=112, shape=[(0, 0.86), (3, 0.98), (44, 1), (47, 0.9), (51, 1), (92, 0.98), (96, 0.9), (100, 1.03), (118, 0.98), (122, 1.02), (136, 0.94), (total, 0.7)],
        breath=0.035, phrase_len=12.0,
        dynamics=[(0, 50), (14, 60), (26, 52), (38, 62), (46, 48), (62, 62), (74, 54), (90, 58), (97, 76), (112, 64), (121, 80), (136, 60), (total, 42)],
        bar=3, offset=1, pulse=1, phrase=12, pickup=1,
        levels=dict(easy=dict(gap=0.95, stars=1, glide=False), normal=dict(gap=0.48, chord=4, stars=3),
                    hard=dict(gap=0.25, chord=3, stars=5)),
        preview=(0, 24.6), resolve=(33, 45, 52, 57, 60, 64, 69),
    )


def released(number, user, editor, title, edition, license="CC0 1.0"):
    source = dict(site="MuseScore", title=title, url=f"https://musescore.com/user/{user}/scores/{number}", ref=f"MuseScore {number}, via PDMX",
                  editor=editor, edition=edition, license=license)
    if license == "CC0 1.0":
        source["licenseUrl"] = "https://creativecommons.org/publicdomain/zero/1.0/"
    return source


OWN = "The arranger's own setting"

SONGS = [
    dict(id="i-got-rhythm", make=i_got_rhythm, title="I Got Rhythm", work="from Girl Crazy", composer="George Gershwin", short="Gershwin", year=1930,
         key="B♭ major", meter="4/4", extent="the refrain, twice", palette=["#F3CBA0", "#EFA9B8"], motif="steps",
         source=released(2152561, 156062, "mateh", "I Got Rythm", OWN)),
    dict(id="mack-the-knife", make=mack_the_knife, title="Mack the Knife", work="from The Threepenny Opera", composer="Kurt Weill", short="Weill", year=1928,
         key="C major", meter="2/2", extent="four verses", palette=["#A9C4EE", "#E3B5C4"], motif="steps",
         source=released(5645249, 32667551, "HorstPauly", "Die Moritat von Mackie Messer", OWN)),
    dict(id="stardust", make=stardust, title="Stardust", work="Popular song", composer="Hoagy Carmichael", short="Carmichael", year=1927,
         key="C major", meter="4/4", extent="the complete refrain", palette=["#C4C9F6", "#F2D9B0"], motif="moon",
         source=released(5969469, 34133357, "Slowpoke", "Stardust - Hoagy Carmichael", OWN)),
    dict(id="aint-she-sweet", make=aint_she_sweet, title="Ain’t She Sweet", work="Popular song", composer="Milton Ager", short="Ager", year=1927,
         key="C major", meter="4/4", extent="the refrain, with its bridge twice", palette=["#F5D8A6", "#F0B7A4"], motif="rays",
         source=released(5354712, 30613796, "jens.dietrich", "Ain t she sweet", OWN)),
    dict(id="carol-of-the-bells", make=carol_of_the_bells, title="Carol of the Bells", work="Shchedryk", composer="Mykola Leontovych", short="Leontovych", year=1916,
         key="G minor", meter="3/4", extent="excerpt of a longer arrangement", palette=["#BCE0E8", "#C5C3F2"], motif="weave",
         source=released(6246322, 32235377, "scott86", "Carol of the Bells", OWN)),
    dict(id="danny-boy", make=danny_boy, title="Danny Boy", work="Londonderry Air", composer="Traditional", short="Irish air", year=None,
         key="E♭ major", meter="4/4", extent="complete", palette=["#B5DDC0", "#DCE6B9"], motif="tide",
         source=released(5932938, 7137131, "SummerOf1353", "Danny Boy", OWN)),
    dict(id="bella-ciao", make=bella_ciao, title="Bella Ciao", work="Partisans’ song", composer="Traditional", short="Italian folk song", year=None,
         key="E minor", meter="4/4", extent="five verses", palette=["#F0A9A2", "#E9C6A0"], motif="steps",
         source=released(5908243, 33815594, "El Piano Master", "Bella Ciao", OWN)),
    dict(id="la-cumparsita", make=la_cumparsita, title="La Cumparsita", work="Tango", composer="Gerardo Matos Rodríguez", short="Matos Rodríguez", year=1916,
         key="G minor", meter="2/4", extent="complete", palette=["#EBA6B4", "#C8A6E3"], motif="orbit",
         source=released(5893007, 30979754, "Pablo Moro", "La cumparsita", OWN)),
    dict(id="daisy-bell", make=daisy_bell, title="Daisy Bell", work="A Bicycle Built for Two", composer="Harry Dacre", short="Dacre", year=1892,
         key="G major", meter="3/4", extent="introduction and refrain, twice", palette=["#F4E2A4", "#BFE0B4"], motif="rays",
         source=released(867626, 1437271, "wrd999", "Daisy Bell", OWN, "Public Domain")),
    dict(id="greensleeves", make=greensleeves, title="Greensleeves", work="A new Northern Dittye", composer="Traditional", short="English folk song", year=1580,
         key="A minor", meter="3/4", extent="complete", palette=["#A9DCC3", "#A8CBE8"], motif="weave",
         source=released(1951286, 3685351, "Lonliness", "Greensleeves", OWN, "Public Domain")),
]
