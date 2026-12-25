"""Arrangements of well-known piano and orchestral pieces, and of three traditional tunes."""
from dataclasses import replace
from functools import partial

from score import Note, splice
from songs import OWN, answer, finish, grid, load, low, mark, octaves, released, sing


def hands(notes, right=1, left=2):
    return [n for n in notes if n.track == right], [n for n in notes if n.track == left]


def lifted(start, stop, step, hold):
    """Pedal down for part of every step."""
    out = []
    for b in grid(start, stop, step):
        out += [(b, True), (b + step * hold, False)]
    return out


def unison(notes):
    """Keep one of any note that several parts play together."""
    best = {}
    for n in notes:
        key = (round(n.beat, 2), n.midi)
        if key not in best or n.dur > best[key].dur:
            best[key] = n
    return sorted(best.values(), key=lambda n: (n.beat, n.midi))


def without(notes, taken):
    held = {(round(n.beat, 2), n.midi) for n in taken}
    return [n for n in notes if (round(n.beat, 2), n.midi) not in held]


def tidy(make, root):
    """Drop any accompaniment note the player already sounds, and any note written twice."""
    piece = make(root)
    played, line = set(), []
    for n in sorted(piece["melody"], key=lambda n: (n.beat, n.role != "melody")):
        key = (round(n.beat, 2), n.midi)
        if key not in played:
            played.add(key)
            line.append(n)
    mine = {id(n) for n in piece["melody"]}
    piece["notes"] = line + without(unison([n for n in piece["notes"] if id(n) not in mine]), line)
    piece["melody"] = line
    return piece


def prelude_in_c(root):
    notes, total = splice(load(f"{root}/wtk1-prelude1.mid"), [(0, 140)])
    upper, lower = hands(notes, right=2, left=1)
    bass = [n for n in lower if abs(n.beat % 2) < 0.02]
    melody = mark(upper + [n for n in lower if abs(n.beat % 2) >= 0.02], "melody")
    mark(bass, "bass")
    finish(melody + bass, total, 3)
    return dict(
        notes=melody + bass, melody=melody, total=total, pedal=grid(0, 128, 4) + [128, 136],
        bpm=72, shape=[(0, 0.9), (4, 1), (72, 1), (76, 0.96), (80, 1), (124, 0.98), (132, 0.88), (136, 0.7), (total, 0.6)],
        breath=0.03, phrase_len=16.0,
        dynamics=[(0, 46), (16, 52), (32, 48), (44, 58), (60, 54), (76, 46), (88, 62), (96, 70), (112, 64), (124, 56), (132, 50), (total, 36)],
        bar=4, offset=0, pulse=1, phrase=4, pickup=0, contour=0.2,
        levels=dict(easy=dict(gap=0.8, stars=1, glide=False), normal=dict(gap=0.4, stars=3), hard=dict(gap=0.2, stars=5)),
        preview=(0, 16), resolve=(36, 48, 55, 60, 64, 67, 72),
    )


def maple_leaf_rag(root):
    # Every strain once, with the last repeated as written.
    notes, total = splice(load(f"{root}/maple.mid"), [(0, 32), (64, 96), (128, 192), (224, 288)])
    right, left = hands(notes)
    melody, inner = sing(right, reach=14)
    low(left, 55)
    for n in left:
        if 0.3 < n.dur <= 0.5:
            n.dur *= 0.7
    finish([n for n in melody + inner + left if n.beat > total - 1], total, 1)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0.5, total - 1.5, 1, 0.42) + [(total - 0.5, True)],
        bpm=92, shape=[(0, 0.95), (4, 1), (62, 1), (64, 0.97), (98, 1), (128, 0.98), (132, 1.01), (188, 1.02), (190.5, 0.94), (total, 0.84)],
        breath=0.01, phrase_len=8.0,
        dynamics=[(0, 70), (13, 60), (16, 50), (20, 68), (30, 76), (32, 60), (48, 70), (64, 72), (77, 60), (80, 50), (84, 68), (96, 80), (112, 72), (128, 66),
                  (144, 76), (158, 72), (160, 78), (178, 88), (total, 94)],
        bar=2, offset=0.5, pulse=0.5, phrase=8, pickup=0.5, contour=0.25,
        alternate=0.3,
        levels=dict(easy=dict(gap=0.7, stars=3, glide=False, hold=0.8), normal=dict(gap=0.36, chord=3, chord_gap=0.5, stars=6),
                    hard=dict(gap=0.18, chord=2, chord_gap=0.36, stars=9)),
        preview=(0, 16), resolve=(32, 44, 51, 56, 60, 63, 68),
    )


def gymnopedie(root):
    notes, total = splice(load(f"{root}/gymnopedie_1.mid"), [(0, 141)])
    right, left = hands(notes)
    chord = [n for n in right if n.midi <= 66 and abs(n.beat % 3 - 1) < 0.02 and n.dur >= 1.9]
    tune = [n for n in right if n not in chord]
    melody, inner = sing(tune, thick=1)
    under = low(left, 47) + mark(chord, "inner") + inner
    # Before the tune enters, the player rocks the chords with the left hand.
    for b in (0, 3, 6, 9, 24, 27, 30, 33):
        for beat in (b, b + 1):
            here = [n for n in under if abs(n.beat - beat) < 0.02]
            if here and not any(abs(n.beat - beat) < 0.02 for n in melody):
                top = max(here, key=lambda n: n.midi)
                top.role = "companion"
                under.remove(top)
                melody.append(top)
    melody, under = answer(melody, under, 36, 138, wait=1.9, clear=0.9)
    finish(melody + under, total, 3)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=grid(0, total, 3),
        bpm=72, shape=[(0, 0.92), (3, 1), (93, 1), (110, 0.97), (116, 0.92), (119, 1), (132, 0.92), (138, 0.76), (total, 0.64)],
        breath=0.03, phrase_len=12.0,
        dynamics=[(0, 44), (12, 52), (24, 46), (36, 54), (54, 46), (66, 58), (80, 62), (92, 52), (100, 50), (120, 54), (132, 44), (total, 34)],
        bar=3, offset=0, pulse=1, phrase=12, pickup=0, contour=0.3,
        levels=dict(easy=dict(gap=1.1, stars=1, glide=False, hold=0.9), normal=dict(gap=0.7, chord=4, stars=2, hold=0.9),
                    hard=dict(gap=0.4, chord=3, stars=3, hold=0.9)),
        preview=(12, 24), resolve=(38, 45, 50, 57, 60, 65, 69),
    )


def fantaisie_impromptu(root):
    # The opening allegro, one phrase of the song at its center, and the coda.
    notes, total = splice(load(f"{root}/chopin_fantaisie-impromptu.mid"), [(0, 200), (472, 552)])
    right, left = hands(notes)
    melody, inner = sing(right, reach=14)
    low(left, 48)
    melody, left = answer(melody, left, 0, 16, wait=0.6, clear=0.2)
    melody, left = answer(melody, left, 158, 198, wait=1.3, clear=0.3)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total,
        pedal=[(0, True), (7.5, False)] + grid(8, 156, 2) + grid(156, 232, 2) + [232, 236, 240, 244, 248, 252, 256, 260, 264, 268, 272, 276],
        bpm=160, shape=[(0, 0.8), (7, 0.8), (9, 0.94), (18, 1), (96, 1), (150, 1), (157, 0.84), (160, 0.52), (164, 0.55), (168, 0.55), (196, 0.54),
                        (199.5, 0.44), (201, 0.98), (230, 1), (244, 0.86), (262, 0.7), (272, 0.5), (total, 0.4)],
        breath=0.01, phrase_len=16.0,
        dynamics=[(0, 84), (7, 70), (8, 58), (16, 60), (46, 70), (96, 78), (124, 66), (146, 86), (158, 72), (164, 50), (184, 62), (198, 50), (201, 78),
                  (224, 82), (236, 62), (256, 52), (total, 38)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.2,
        alternate=0.3,
        levels=dict(easy=dict(gap=0.7, stars=3, glide=False), normal=dict(gap=0.36, chord=4, stars=6), hard=dict(gap=0.18, chord=3, stars=10)),
        preview=(16, 48), resolve=(37, 49, 56, 61, 64, 68),
    )


def revolutionary(root):
    notes, total = splice(load(f"{root}/op-10-12-wfi.mid"), [(0, 334)])
    right, left = hands(notes)
    melody, inner = sing(right)
    low(left, 43)
    melody, left = answer(melody, left, 0, total, wait=0.45, clear=0.2)
    finish(melody + inner + left, total, 2)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=[0, 4, 8, 12] + grid(16, 24, 2) + grid(24, 328, 2) + [328, 332],
        bpm=152, shape=[(0, 0.86), (5, 1), (30, 1), (38, 0.97), (70, 0.95), (74, 1), (108, 1), (132, 1.02), (144, 0.97), (158, 0.92), (162, 0.98), (226, 0.96),
                        (232, 1), (290, 0.94), (300, 0.86), (316, 0.8), (320, 0.92), (327, 0.94), (330, 0.8), (total, 0.62)],
        breath=0.01, phrase_len=8.0,
        dynamics=[(0, 90), (18, 84), (32, 64), (36, 70), (52, 80), (70, 58), (76, 68), (96, 76), (106, 92), (116, 80), (136, 92), (144, 98), (158, 84), (162, 94),
                  (184, 78), (196, 74), (218, 92), (230, 62), (240, 76), (256, 92), (276, 80), (290, 58), (316, 44), (320, 88), (328, 98), (total, 98)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.2,
        alternate=0.3,
        levels=dict(easy=dict(gap=0.74, stars=3, glide=False), normal=dict(gap=0.37, chord=3, chord_gap=0.5, stars=6),
                    hard=dict(gap=0.185, chord=2, chord_gap=0.38, stars=10)),
        preview=(35.5, 64), resolve=(36, 43, 48, 55, 60, 64, 67),
    )


def prelude_in_g_minor(root):
    # The march, a glimpse of the song in the middle, and the march's last page.
    notes, total = splice(load(f"{root}/rach-prelude23-05.mid"), [(34, 160), (280, 337.25)])
    right, left = hands(notes)
    melody, inner = sing(right, reach=12)
    low(left, 45)
    song = 98
    march = 126
    melody, left = answer(melody, left, song, march, wait=0.7, clear=0.2)
    finish(melody + inner + left, total, 2)
    return dict(
        notes=melody + inner + left, melody=melody, total=total,
        pedal=lifted(0, song - 2, 1, 0.45) + grid(song, march, 2) + lifted(march, total - 9, 1, 0.45) + [(total - 5.25, True)],
        bpm=108, shape=[(0, 0.96), (4, 1), (22, 0.97), (26, 1), (56, 1.02), (60, 0.98), (88, 0.98), (95, 0.8), (song, 0.56), (102, 0.6), (120, 0.6),
                        (march - 1, 0.52), (march + 1, 0.94), (134, 1), (160, 1), (172, 1), (180, 1), (total, 0.9)],
        breath=0.012, phrase_len=8.0,
        dynamics=[(0, 58), (8, 66), (16, 78), (20, 86), (25, 74), (26, 94), (42, 98), (52, 104), (57, 96), (58, 84), (72, 78), (80, 64), (92, 50), (song, 48),
                  (112, 62), (124, 52), (march, 88), (140, 80), (154, 90), (166, 66), (174, 50), (total - 5, 42), (total, 38)],
        bar=2, offset=0, pulse=0.5, phrase=4, pickup=0, contour=0.2,
        levels=dict(easy=dict(gap=0.7, stars=3, glide=False), normal=dict(gap=0.36, chord=3, chord_gap=0.5, stars=6),
                    hard=dict(gap=0.19, chord=2, chord_gap=0.38, stars=9)),
        preview=(0, 16), resolve=(31, 43, 50, 55, 58, 62, 67),
    )


def moonlight_third(root):
    # The first theme in full, then the second theme and closing pages from the return in the home key.
    notes, total = splice(load(f"{root}/moonlight-mids/moonlight3.mid"), [(0, 56), (464, 628), (760, 802)])
    right, left = hands(notes)
    melody, inner = sing(right)
    low(left, 48)
    second, close, end = 56, 196, 220
    pedal = [(b + d, d == 0) for b in grid(0, 48, 4) for d in (0, 3.9)] + [(52, True), (55.5, False)]
    pedal += lifted(second, total - 4, 2, 0.8) + [(total - 4, True)]
    finish(melody + inner + left, total, 1)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=pedal,
        bpm=160, shape=[(0, 0.96), (4, 1), (50, 1), (53, 0.86), (55.8, 0.7), (57, 0.98), (116, 1), (140, 1), (194, 1), (close, 0.98), (end - 1, 0.97), (end, 1),
                        (252, 1.02), (258, 0.98), (total, 0.86)],
        breath=0.008, phrase_len=8.0,
        dynamics=[(0, 56), (6.5, 56), (7, 94), (8, 58), (14.5, 58), (15, 94), (16, 60), (22.5, 62), (23, 96), (24, 72), (32, 88), (36, 62), (48, 78), (53, 92), (second, 64),
                  (72, 74), (88, 84), (102, 66), (124, 72), (138, 82), (164, 72), (180, 90), (194, 86), (close, 60), (end - 2, 74), (end, 82), (248, 94), (total, 104)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.2,
        alternate=0.3,
        levels=dict(easy=dict(gap=0.72, stars=3, glide=False), normal=dict(gap=0.36, chord=4, chord_gap=0.5, stars=6),
                    hard=dict(gap=0.18, chord=2, chord_gap=0.36, stars=10)),
        preview=(0, 32), resolve=(37, 49, 56, 61, 64, 68),
    )


def la_campanella(root):
    notes, total = splice(load(f"{root}/la_campanella.mid"), [(0, 60), (126, 177), (376.5, 435)])
    right, left = hands(notes, 0, 1)
    melody, inner = sing(right, reach=14)
    low(left, 50)
    melody, left = answer(melody, left, 111, total - 6, wait=0.7, clear=0.2)
    storm = 111
    finish(melody + inner + left, total, 2)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, total - 4, 1.5, 0.85) + [(total - 3, True)],
        bpm=100, shape=[(0, 0.86), (6, 0.94), (12, 1), (44, 0.98), (54, 0.9), (60, 0.96), (62, 1.02), (82, 0.9), (86, 1), (108, 0.96), (110.5, 0.86), (storm + 3, 1.04),
                        (160, 1.08), (total - 4, 0.9), (total, 0.7)],
        breath=0.02, phrase_len=6.0,
        dynamics=[(0, 52), (12, 54), (24, 50), (36, 60), (54, 56), (60, 54), (78, 64), (84, 60), (106, 74), (storm, 86), (130, 94), (150, 98), (total, 104)],
        bar=3, offset=1.5, pulse=0.5, phrase=6, pickup=0, contour=0.12,
        alternate=0.3,
        levels=dict(easy=dict(gap=0.7, stars=3, glide=False), normal=dict(gap=0.38, chord=4, chord_gap=0.5, stars=6),
                    hard=dict(gap=0.19, chord=3, chord_gap=0.4, stars=10)),
        preview=(12, 30), resolve=(32, 44, 51, 56, 59, 63, 68),
    )


def flight_of_the_bumblebee(root):
    notes, total = splice(load(f"{root}/flight_of_the_bumblebee.mid"), [(0, 201)])
    right, left = hands(notes, 0, 1)
    melody, inner = sing(right)
    low(left, 48)
    melody, left = answer(melody, left, 0, total, wait=0.45, clear=0.2)
    finish(melody + inner + left, total, 1)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, total - 1, 1, 0.35),
        bpm=138, shape=[(0, 0.94), (8, 0.98), (20, 1), (180, 1.02), (196, 1.02), (200, 0.96), (total, 0.9)],
        breath=0.006, phrase_len=8.0,
        dynamics=[(0, 82), (8, 58), (12, 48), (28, 54), (44, 66), (52, 58), (76, 62), (100, 56), (116, 72), (140, 60), (160, 68), (180, 58), (194, 50), (199, 74), (total, 84)],
        bar=2, offset=0, pulse=1, phrase=4, pickup=0, contour=0.2,
        alternate=0.3,
        levels=dict(easy=dict(gap=0.8, stars=3, glide=False), normal=dict(gap=0.42, stars=6), hard=dict(gap=0.2, chord=3, stars=10)),
        preview=(12, 44), resolve=(33, 45, 52, 57, 60, 64, 69),
    )


def hungarian_rhapsody(root):
    # The lassan's opening call, then the friska's best-known pages.
    source = load(f"{root}/hungarian_rhapsody_2.mid")
    # The last three chords lose their flats in this edition, so they are lowered back into the key.
    for n in source:
        if n.beat >= 908.4:
            n.midi -= 1
    notes, total = splice(source, [(0, 14), (392, 584), (888, 917)])
    right, left = hands(notes, 0, 1)
    friska, end = 14, 206
    melody, inner = sing(right, reach=14)
    low(left, 50)
    melody, left = answer(melody, left, 0, friska, wait=0.4, clear=0.3)
    finish(melody + inner + left, total, 2)
    return dict(
        notes=melody + inner + left, melody=melody, total=total,
        pedal=[0, 1, 4, 6, 7, 10, 12] + lifted(friska, end, 1, 0.45) + lifted(end, total - 1.4, 0.5, 0.8) + [(total - 0.6, True)],
        bpm=138, shape=[(0, 0.4), (13, 0.38), (14.2, 0.84), (30, 0.94), (100, 1), (150, 1), (190, 1.05), (204, 1), (end, 0.96), (224, 1), (230, 0.82), (total, 0.72)],
        breath=0.008, phrase_len=8.0,
        dynamics=[(0, 90), (12, 78), (friska, 52), (30, 62), (45, 60), (46, 76), (62, 66), (78, 68), (100, 74), (109, 66), (128, 72), (152, 78), (172, 88), (192, 94),
                  (end, 98), (total, 106)],
        bar=2, offset=0, pulse=0.5, phrase=8, pickup=0, contour=0.2,
        alternate=0.3,
        levels=dict(easy=dict(gap=0.8, stars=3, glide=False), normal=dict(gap=0.42, chord=3, chord_gap=0.5, stars=6),
                    hard=dict(gap=0.2, chord=2, chord_gap=0.42, stars=9)),
        preview=(30, 62), resolve=(30, 42, 49, 54, 58, 61, 66),
    )


def auld_lang_syne(root):
    # Verse and chorus, then both again a step higher and in octaves.
    source = load(f"{root}/auld_lang_syne.mid")
    first, half = splice(source, [(0, 64)])
    lead, lift = 0, 64
    notes = first + [replace(n, beat=n.beat + lift, midi=n.midi + 2) for n in first]
    total = 2 * half
    right, left = hands(notes, 0, 1)
    melody, inner = sing(right)
    low(left, 48)
    melody = octaves(melody, lift, total)
    left += [replace(n, midi=n.midi - 12, role="bass") for n in left if n.role == "bass" and n.beat >= lift and n.midi - 12 >= 28]
    melody, left = answer(melody, left, 0, total - 4, wait=0.9, clear=0.45)
    finish(melody + inner + left, total, 2)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=grid(lead, total, 1),
        bpm=96, shape=[(0, 0.9), (2, 1), (30, 1), (32, 0.93), (34, 1), (61, 0.9), (64, 0.88), (66, 1.03), (94, 1.02), (96.5, 0.92), (99, 1), (120, 0.96), (total, 0.7)],
        breath=0.02, phrase_len=8.0,
        dynamics=[(0, 54), (16, 62), (30, 56), (33, 66), (46, 74), (60, 58), (64, 70), (80, 82), (94, 76), (98, 86), (110, 96), (120, 88), (total, 74)],
        bar=4, offset=1, pulse=1, phrase=8, pickup=1,
        levels=dict(easy=dict(gap=0.86, stars=1, glide=False), normal=dict(gap=0.44, chord=3, chord_gap=0.5, stars=3),
                    hard=dict(gap=0.22, chord=2, chord_gap=0.44, stars=5)),
        preview=(32, 61), resolve=(31, 43, 50, 55, 59, 62, 67),
    )


def amazing_grace(root):
    notes, total = splice(load(f"{root}/amazing_grace.mid"), [(0, 45), (114, 156), (192, 254)])
    right, left = hands(notes, 0, 1)
    melody, inner = sing(right)
    low(left, 48)
    melody, left = answer(melody, left, 0, total - 8, wait=0.9, clear=0.45)
    second, third = 45, 87
    finish(melody + inner + left, total, 4)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=[0] + grid(3, total, 3),
        bpm=80, shape=[(0, 0.8), (3, 0.88), (20, 0.94), (41, 0.86), (second - 0.5, 0.78), (second + 2, 1), (84, 0.98), (third, 0.94), (third + 3, 1.02), (112, 1.03), (134, 0.96),
                       (141, 0.8), (total, 0.62)],
        breath=0.04, phrase_len=12.0,
        dynamics=[(0, 46), (12, 54), (24, 62), (42, 48), (second, 54), (64, 66), (80, 62), (third, 58), (100, 74), (117, 84), (132, 76), (141, 54), (total, 40)],
        bar=3, offset=0, pulse=1, phrase=12, pickup=1,
        levels=dict(easy=dict(gap=0.95, stars=1, glide=False), normal=dict(gap=0.46, chord=4, chord_gap=0.6, stars=3),
                    hard=dict(gap=0.24, chord=3, chord_gap=0.46, stars=5)),
        preview=(2, 21), resolve=(31, 43, 50, 55, 59, 62, 67),
    )


def swan_lake(root):
    notes, total = splice(load(f"{root}/swan_lake.mid"), [(0, 232)])
    right, left = hands(notes, 0, 1)
    melody, inner = sing(right, reach=12, overlap=0.4)
    low(left, 47)
    melody, left = answer(melody, left, 4, total - 6, wait=1.3, clear=0.3)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=grid(0, 188, 2) + [188, 190, 191] + grid(192, total, 2),
        bpm=104, shape=[(0, 0.86), (4, 0.94), (34, 0.96), (38, 1), (68, 0.94), (72, 0.9), (75, 1), (130, 1), (134, 1.08), (170, 1.12), (182, 1.04), (190, 0.78), (193, 0.92),
                        (206, 0.9), (216, 0.84), (total, 0.64)],
        breath=0.025, phrase_len=8.0,
        dynamics=[(0, 46), (4, 54), (34, 50), (38, 60), (62, 74), (71, 72), (74, 92), (100, 96), (118, 88), (132, 82), (150, 92), (170, 102), (186, 98), (192, 80), (206, 64),
                  (216, 50), (total, 38)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0,
        levels=dict(easy=dict(gap=0.9, stars=1, glide=False), normal=dict(gap=0.46, chord=3, chord_gap=0.5, stars=4),
                    hard=dict(gap=0.24, chord=2, chord_gap=0.46, stars=6)),
        preview=(4, 32), resolve=(35, 47, 54, 59, 62, 66, 71),
    )


def liebestraum(root):
    # The first phrase, the climb to the climax, and the last verse with its coda.
    notes, total = splice(load(f"{root}/liebestraum_3.mid"), [(0, 37), (217, 355), (421, 535)])
    climb, last = 37, 175
    tune, arps = [], []
    for n in notes:
        tenor = n.track == 1 and n.midi >= 58 and n.dur >= 0.9 and (n.beat < climb)
        if n.track == 0 or tenor or n.beat < 0.5:
            tune.append(n)
        else:
            arps.append(n)
    melody, inner = sing(tune, overlap=9)
    for n in melody:
        if n.beat < climb and n.dur < 0.9 and n.track == 0:
            n.role = "companion"
    low(arps, 50)
    melody, arps = answer(melody, arps, climb, total - 8, wait=0.95, clear=0.4)
    finish(melody + inner + arps, total, 3)
    return dict(
        notes=melody + inner + arps, melody=melody, total=total, pedal=[0] + grid(1, total, 3),
        bpm=138, shape=[(0, 0.8), (4, 0.94), (30, 0.95), (36.5, 0.8), (40, 1), (100, 1.06), (150, 1.02), (166, 0.9), (174, 0.72), (178, 0.92), (222, 0.86), (230, 0.92),
                        (262, 0.82), (278, 0.7), (total, 0.5)],
        breath=0.035, phrase_len=12.0,
        dynamics=[(0, 56), (12, 62), (30, 52), (38, 72), (62, 84), (100, 92), (124, 94), (150, 82), (168, 70), (175, 52), (196, 60), (222, 48), (240, 54), (262, 42), (total, 34)],
        bar=6, offset=1, pulse=3, phrase=6, pickup=1, contour=0.2,
        levels=dict(easy=dict(gap=0.85, stars=2, glide=False), normal=dict(gap=0.43, chord=3, chord_gap=0.6, stars=5),
                    hard=dict(gap=0.21, chord=3, chord_gap=0.43, stars=8)),
        preview=(0, 25), resolve=(32, 44, 51, 56, 60, 63, 68),
    )


def nocturne_c_sharp_minor(root):
    notes, total = splice(load(f"{root}/nocturne_c_sharp_minor.mid"), [(0, 76), (214, 245.8)])
    right, left = hands(notes, 0, 1)
    melody, inner = sing(right)
    low(left, 48)
    coda = 76
    melody, left = answer(melody, left, 0, total - 6, wait=0.95, clear=0.45)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=[0, 1.5, 2, 3, 4, 5, 8, 9.5, 10, 11, 12, 13] + grid(16, 104, 2) + [104],
        bpm=58, shape=[(0, 0.9), (4, 0.9), (7.5, 0.8), (9, 0.88), (15.5, 0.72), (17, 1), (40, 1), (47, 0.9), (50, 1), (66, 1.02), (70, 0.9), (75, 0.8), (coda + 2, 0.98), (92, 1),
                       (100, 0.84), (total, 0.64)],
        breath=0.05, phrase_len=8.0,
        dynamics=[(0, 58), (6, 48), (8, 42), (15, 38), (17, 58), (30, 54), (40, 66), (46, 52), (49, 62), (58, 80), (66, 66), (74, 52), (coda, 52), (88, 56), (96, 46), (total, 36)],
        bar=4, offset=0, pulse=1, phrase=4, pickup=0,
        alternate=0.3,
        levels=dict(easy=dict(gap=0.98, stars=2, glide=False), normal=dict(gap=0.49, chord=4, chord_gap=0.7, stars=4),
                    hard=dict(gap=0.23, chord=2, chord_gap=0.49, stars=7)),
        preview=(16, 32), resolve=(37, 49, 56, 61, 64, 68),
    )


def blue_danube(root):
    # The first waltz, the second, and the last return of the opening tune.
    seg = [(132, 276), (324, 372), (420, 516), (1512, 1578)]
    notes, total = splice(load(f"{root}/blue_danube.mid"), seg)
    right, left = hands(notes, 0, 1)
    melody, inner = sing(right)
    low(left, 50)
    second, third, coda = 144, 192, 288
    finish([n for n in melody + inner + left if n.beat >= total - 7], total, 1)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, total - 6, 3, 0.7) + [(total - 6, True)],
        bpm=172, shape=[(0, 0.7), (4, 0.84), (12, 0.96), (24, 1), (92, 1), (96, 0.92), (100, 1), (140, 0.98), (144, 0.9), (150, 1.02), (190, 1), (193, 0.88), (200, 0.94), (236, 0.92),
                        (240, 0.84), (246, 1.02), (coda, 1.02), (344, 1.05), (total - 4, 0.94), (total, 0.8)],
        breath=0.02, phrase_len=12.0,
        dynamics=[(0, 52), (40, 60), (70, 78), (92, 72), (96, 60), (140, 70), (second, 72), (188, 82), (third, 58), (238, 60), (246, 76), (284, 82), (coda, 66), (320, 78), (348, 94), (total, 100)],
        bar=3, offset=0, pulse=1, phrase=12, pickup=1, contour=0.25,
        alternate=0.3,
        levels=dict(easy=dict(gap=0.68, stars=2, glide=False), normal=dict(gap=0.34, chord=3, chord_gap=0.5, stars=4),
                    hard=dict(gap=0.17, chord=2, chord_gap=0.34, stars=7)),
        preview=(0, 48), resolve=(38, 50, 57, 62, 66, 69, 74),
    )


def korobeiniki(root):
    # The folk tune five times over, faster each time, above a new accompaniment.
    tune, verse = splice(load(f"{root}/korobeiniki.mid"), [(0, 32)])
    harmony = "B B E E B B E E A A G G B B E E".split()
    tones = dict(E=(40, 47, 52, 55, 59), B=(35, 47, 51, 54, 57), A=(45, 52, 57, 60, 64), G=(43, 50, 55, 59, 62))
    scale = {m for m in range(128) if m % 12 in (4, 6, 7, 9, 11, 0, 2)}
    melody, others = [], []

    def put(beat, dur, midi, role, into):
        into.append(Note(beat, dur, midi, 0, beat, role))

    def third(midi):
        steps, m = 0, midi
        while steps < 2:
            m -= 1
            steps += m in scale
        return m

    for k, up in enumerate((0, 0, 1, 3, 3)):
        start = k * verse
        for n in tune:
            put(start + n.beat, n.dur, n.midi + up + (12 if k in (1, 2, 4) else 0), "melody", melody)
            if k == 2 and n.beat % 2 == 0:
                put(start + n.beat, n.dur, third(n.midi + 12) + up, "companion", melody)
            if k in (3, 4) and n.beat % 1 == 0:
                put(start + n.beat, n.dur, n.midi + up + (12 if k == 3 else 0), "companion", melody)
        for i, name in enumerate(harmony):
            bass, *chord = (m + up for m in tones[name])
            b = start + 2 * i
            fifth = chord[0] - (12 if chord[0] > bass + 9 else 0)
            if k == 0:
                for j, m in enumerate((bass, chord[1], chord[2], chord[1])):
                    put(b + j * 0.5, 0.5, m, "bass" if j == 0 else "inner", others)
            else:
                put(b, 0.45, bass - (12 if k >= 3 and bass >= 40 else 0), "bass", others)
                put(b + 1, 0.45, fifth, "bass", others)
                if k >= 3:
                    put(b, 0.45, bass, "bass", others)
                for off in (0.5, 1.5):
                    for m in chord[1:]:
                        put(b + off, 0.3, m, "inner", others)
                if k == 4:
                    for off in (0.75, 1.75):
                        put(b + off, 0.2, chord[-1], "inner", others)
        # Where the tune rests, the player picks up the accompaniment's turn back.
        for b in (14, 30):
            chord = [m + up for m in tones["E"]]
            for j, m in enumerate((chord[3], chord[4])):
                put(start + b + 1 + 0.5 * j, 0.45, m + (12 if k in (1, 2, 4) else 0), "companion", melody)
    total = 5 * verse
    melody = [n for n in melody if n.beat < total - 1]
    for n in melody + others:
        if n.beat >= total - 2 and n.beat < total - 1:
            n.dur = 0.6
    others = [n for n in others if n.beat < total - 1]
    for m in (31, 43, 50, 55, 58, 62):
        put(total - 0.99, 2.0, m, "bass" if m < 45 else "inner", others)
    for m, role in ((79, "melody"), (67, "companion")):
        put(total - 1, 2.0, m, role, melody)
    return dict(
        notes=melody + others, melody=melody, total=total, pedal=grid(0, verse, 2) + lifted(verse, total - 2, 1, 0.4) + [(total - 1, True)],
        bpm=150, shape=[(0, 0.68), (30, 0.7), (34, 0.78), (62, 0.8), (66, 0.88), (94, 0.9), (98, 0.98), (126, 1), (128, 1), (131, 1.12), (156, 1.18), (total, 1.0)],
        breath=0.006, phrase_len=8.0,
        dynamics=[(0, 52), (30, 58), (33, 60), (62, 68), (65, 70), (94, 76), (97, 84), (126, 84), (130, 90), (total, 104)],
        bar=2, offset=0, pulse=1, phrase=8, pickup=0, contour=0.25,
        levels=dict(easy=dict(gap=0.74, stars=2, glide=False), normal=dict(gap=0.38, chord=3, chord_gap=0.48, stars=4),
                    hard=dict(gap=0.17, chord=3, chord_gap=0.34, stars=7)),
        preview=(64, 96), resolve=(31, 43, 50, 55, 58, 62, 67),
    )


def lacrimosa(root):
    notes, total = splice(load(f"{root}/lacrimosa.mid"), [(0, 180.5)])
    # Thalberg rolls the choir's chords; set on the beat, the soprano lines up with the violins.
    choir = [n for n in notes if n.track == 1]
    for n in choir:
        if 0 < n.beat % 0.5 < 0.2:
            n.dur += n.beat % 0.5
            n.beat -= n.beat % 0.5
    violins = [n for n in notes if n.track == 0]
    soprano, chords = sing(choir, thick=0, overlap=0.3)
    sighs, rest = sing(violins)
    sung = {(round(n.beat, 2), n.midi) for n in soprano}
    sighs = [n for n in sighs if (round(n.beat, 2), n.midi) not in sung]
    for n in sighs:
        n.role = "companion" if any(abs(n.beat - m.beat) < 0.02 for m in soprano) else "melody"
    melody = soprano + sighs
    bass = low([n for n in notes if n.track == 2], 50)
    others = without(chords + rest + bass, melody)
    finish(melody + others, total, 2)
    return dict(
        notes=melody + others, melody=melody, total=total, pedal=grid(0, 174, 1.5) + [174],
        bpm=80, shape=[(0, 0.9), (6, 0.96), (13, 1), (40, 1.02), (72, 0.98), (84, 0.96), (108, 0.96), (120, 0.9), (126, 1), (160, 0.98), (170, 0.84), (174, 0.6), (total, 0.5)],
        breath=0.025, phrase_len=12.0,
        dynamics=[(0, 48), (12, 54), (24, 56), (36, 74), (44, 92), (48, 74), (72, 84), (83, 68), (84, 52), (108, 56), (118, 52), (126, 80), (138, 88), (150, 94), (164, 82), (172, 72),
                  (174, 84), (total, 60)],
        bar=6, offset=0, pulse=1.5, phrase=6, pickup=0,
        levels=dict(easy=dict(gap=0.8, stars=2, glide=False), normal=dict(gap=0.4, chord=3, chord_gap=0.7, stars=4),
                    hard=dict(gap=0.24, chord=2, chord_gap=0.36, stars=6)),
        preview=(12, 30), resolve=(38, 45, 50, 57, 62, 65, 69),
    )


def strings(root, name, seg):
    """Reduce a string score to two hands: the leading violin for the player, the rest beneath."""
    notes, total = splice(load(f"{root}/{name}.mid"), seg)
    solo = [n for n in notes if n.track == 1]
    playing = {int(n.beat) for n in solo}
    lead = solo + [n for n in notes if n.track == 2 and int(n.beat) not in playing]
    others = unison([n for n in notes if n.track in (3, 4, 5)] + [n for n in notes if n.track == 2 and int(n.beat) in playing])
    return lead, without(others, lead), total


def thin(notes, step):
    """Leave out inner notes that only repeat a pitch between the main pulses."""
    return [n for n in notes if n.dur > 0.3 or abs(n.beat / step - round(n.beat / step)) < 0.02 or n.track == 5]


def summer(root):
    lead, others, total = strings(root, "summer-presto", [(0, 129), (252, 390)])
    melody, inner = sing(lead)
    others = low(thin(others, 0.5), 50)
    melody, others = answer(melody, others, 0, total - 3, wait=0.45, clear=0.2)
    under = without(inner, melody) + others
    finish([n for n in melody + under if n.beat >= total - 6], total, 1)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=lifted(0, total - 3, 1.5, 0.7) + [(total - 3, True)],
        bpm=146, shape=[(0, 0.96), (4, 1), (112, 1), (126, 0.97), (129, 1), (240, 1), (255, 1.02), (262, 0.96), (total, 0.84)],
        breath=0.006, phrase_len=12.0,
        dynamics=[(0, 88), (12, 78), (27, 72), (48, 88), (60, 70), (84, 82), (92, 90), (111, 84), (118, 72), (129, 88), (150, 70), (166, 62), (178, 82), (200, 90), (216, 78), (232, 88), (total, 102)],
        bar=3, offset=0, pulse=1, phrase=6, pickup=0, contour=0.15,
        alternate=0.3,
        levels=dict(easy=dict(gap=0.72, stars=3, glide=False), normal=dict(gap=0.39, chord=4, stars=6), hard=dict(gap=0.195, chord=3, stars=9)),
        preview=(27, 57), resolve=(31, 43, 50, 55, 58, 62, 67),
    )


def winter(root):
    lead, others, total = strings(root, "winter-allegro", [(0, 104), (212, 252)])
    melody, inner = sing(lead)
    others = low(thin(others, 0.5), 50)
    melody, others = answer(melody, others, 0, total - 5, wait=0.45, clear=0.2)
    under = without(inner, melody) + others
    finish([n for n in melody + under if n.beat >= total - 5], total, 2)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=lifted(0, total - 4, 1, 0.6) + [(total - 4, True)],
        bpm=76, shape=[(0, 0.96), (4, 1), (42, 1), (46, 0.96), (52, 1), (100, 1), (104, 0.97), (108, 1), (136, 0.98), (total - 4, 0.82), (total, 0.7)],
        breath=0.01, phrase_len=8.0,
        dynamics=[(0, 46), (12, 56), (28, 66), (44, 78), (52, 72), (56, 80), (72, 70), (76, 88), (100, 90), (104, 64), (112, 86), (136, 98), (total, 94)],
        bar=4, offset=0, pulse=0.5, phrase=4, pickup=0, contour=0.15,
        alternate=0.3,
        levels=dict(easy=dict(gap=0.78, stars=2, glide=False), normal=dict(gap=0.39, chord=4, stars=5), hard=dict(gap=0.19, chord=3, stars=9)),
        preview=(76, 92), resolve=(29, 41, 48, 53, 56, 60, 65),
    )


def typeset(number, stamp, editor, title, edition, license="Public Domain"):
    source = dict(title=title, url=f"https://www.mutopiaproject.org/cgibin/piece-info.cgi?id={number}", ref=f"Mutopia-{stamp}-{number}",
                  editor=editor, edition=edition, license=license)
    if license.startswith("CC BY-SA"):
        source["licenseUrl"] = f"https://creativecommons.org/licenses/by-sa/{license.split()[-1]}/"
    return source


TRADITIONAL = [
    dict(id="korobeiniki", make=korobeiniki, title="Korobeiniki", work="The tune heard in Tetris", composer="Traditional", short="Russian folk song", year=1861,
         key="E minor", meter="2/4", extent="the folk tune, five times", palette=["#A6D8EE", "#C3B4F0"], motif="steps",
         source=dict(released(4942571, 19359462, "f0lk", "Korobeiniki", "The tune alone; the accompaniment is new", "Public Domain"), by="typeset")),
    dict(id="auld-lang-syne", make=auld_lang_syne, title="Auld Lang Syne", work="Words by Robert Burns", composer="Traditional", short="Scottish folk song", year=1799,
         key="F major", meter="4/4", extent="two verses and choruses", palette=["#F2DDAE", "#B9D6F2"], motif="rays",
         source=released(4512, 5, "Nicolas", "Auld Lang Syne", OWN)),
    dict(id="amazing-grace", make=amazing_grace, title="Amazing Grace", work="New Britain", composer="Traditional", short="American hymn", year=1835,
         key="G major", meter="3/4", extent="three verses", palette=["#F0D6C2", "#BFD9C9"], motif="tide",
         source=released(4460386, 11652586, "BreezePiano", "Amazing Grace in G major for Piano", OWN)),
]

PIECES = [
    dict(id="gymnopedie", make=gymnopedie, title="Gymnopédie No. 1", work="Trois Gymnopédies", composer="Erik Satie", short="Satie", year=1888,
         key="D major", meter="3/4", extent="complete, without the repeat", palette=["#D9DDE8", "#B7C6E2"], motif="moon",
         source=typeset(37, "2014/12/14", "Evin Robertson", "Gymnopédie No. 1", "Dover")),
    dict(id="swan-lake", make=swan_lake, title="Swan Lake", work="Scene from Act II, Op. 20", composer="Pyotr Ilyich Tchaikovsky", short="Tchaikovsky", year=1877,
         key="B minor", meter="4/4", extent="complete scene", palette=["#C9DCF4", "#A3B3E0"], motif="tide",
         source=released(504301, 38235231, "Unregistered_user", "Swan Lake (ballet), Op.20", "The uploader's piano reduction")),
    dict(id="liebestraum", make=liebestraum, title="Liebestraum No. 3", work="Notturno in A♭ major, S. 541", composer="Franz Liszt", short="Liszt", year=1850,
         key="A♭ major", meter="6/4", extent="opening, climax and last verse", palette=["#F2BFCB", "#D7BEF0"], motif="moon",
         source=dict(released(6282292, 33306646, "venson72150", "Liebestraum No.3 in A-flat major", "After Liszt's text"), by="typeset")),
    dict(id="nocturne-c-sharp-minor", make=nocturne_c_sharp_minor, title="Nocturne in C♯ minor", work="Lento con gran espressione, B. 49", composer="Frédéric Chopin", short="Chopin", year=1830,
         key="C♯ minor", meter="4/4", extent="opening section and coda", palette=["#A8B4DE", "#C7A9D6"], motif="moon",
         source=dict(released(5615774, 32306455, "janiyaaaaa", "Nocturne No.20 in C-Sharp minor, B.49", "After Chopin's text"), by="typeset")),
    dict(id="prelude-in-c", make=prelude_in_c, title="Prelude in C", work="The Well-Tempered Clavier, BWV 846", composer="Johann Sebastian Bach", short="Bach", year=1722,
         key="C major", meter="4/4", extent="complete", palette=["#C6E3D4", "#E4E6BE"], motif="orbit",
         source=typeset(5, "2011/09/12", "Tobias Erbsland", "Das Wohltemperierte Clavier I, Praeludium I", "Unknown")),
    dict(id="blue-danube", make=blue_danube, title="The Blue Danube", work="Waltz, Op. 314", composer="Johann Strauss II", short="Strauss", year=1866,
         key="D major", meter="3/4", extent="the first two waltzes and the ending", palette=["#9FC9F0", "#BFE3E6"], motif="orbit",
         source=released(114435, 24069, "hmscomp", "On the Beautiful Blue Danube", "The uploader's piano score")),
    dict(id="lacrimosa", make=lacrimosa, title="Lacrimosa", work="Requiem, K. 626", composer="Wolfgang Amadeus Mozart", short="Mozart", year=1791,
         key="D minor", meter="12/8", extent="complete, in Thalberg’s piano version", palette=["#B3A5D8", "#8FA3D4"], motif="tide",
         source=dict(released(5925938, 32306455, "janiyaaaaa", "Lacrimosa (arr. by Thalberg)", "Sigismond Thalberg, L'art du chant, Op. 70"), by="typeset")),
    dict(id="winter", make=winter, title="Winter", work="The Four Seasons, Op. 8 No. 4", composer="Antonio Vivaldi", short="Vivaldi", year=1725,
         key="F minor", meter="4/4", extent="excerpt of the first movement", palette=["#D3EBF7", "#A9C1EA"], motif="weave",
         source=typeset(351, "2010/02/08", "Anonymous", "L'Inverno / Winter", "Performers' Facsimiles", "CC BY-SA 3.0")),
    dict(id="summer-storm", make=summer, title="Summer, the Storm", work="The Four Seasons, Op. 8 No. 2", composer="Antonio Vivaldi", short="Vivaldi", year=1725,
         key="G minor", meter="3/4", extent="excerpt of the last movement", palette=["#F2C48F", "#E59AA0"], motif="weave",
         source=typeset(336, "2010/02/08", "Anonymous", "Estate / Summer", "Performers' Facsimiles", "CC BY-SA 3.0")),
    dict(id="moonlight-third", make=moonlight_third, title="Moonlight, 3rd movement", work="Sonata No. 14, Op. 27 No. 2, Presto agitato", composer="Ludwig van Beethoven", short="Beethoven",
         year=1802, key="C♯ minor", meter="4/4", extent="excerpt of both main themes", palette=["#8FA8F0", "#B48BE0"], motif="tide",
         source=typeset(276, "2007/02/11", "Stewart Holmes", "Sonata No. 14 “Moonlight”", "Berners, 1908, ed. A. Winterberger", "CC BY-SA 2.5")),
    dict(id="maple-leaf-rag", make=maple_leaf_rag, title="Maple Leaf Rag", work="Piano rag", composer="Scott Joplin", short="Joplin", year=1899,
         key="A♭ major", meter="2/4", extent="every strain, mostly without repeats", palette=["#F0B98C", "#E8D08F"], motif="steps",
         source=typeset(23, "2011/11/13", "Chris Sawer", "Maple Leaf Rag", "First edition, 1899")),
    dict(id="hungarian-rhapsody", make=hungarian_rhapsody, title="Hungarian Rhapsody No. 2", work="S. 244 No. 2", composer="Franz Liszt", short="Liszt", year=1851,
         key="C♯ minor", meter="2/4", extent="opening and part of the friska", palette=["#F0A58F", "#F0D08C"], motif="rays",
         source=dict(released(2577171, 6009701, "King Feraligatr", "Liszt- Hungarian Rhapsody No. 2", "After Liszt's text", "Public Domain"), by="typeset")),
    dict(id="rachmaninoff-g-minor", make=prelude_in_g_minor, title="Prelude in G minor", work="Op. 23 No. 5", composer="Sergei Rachmaninoff", short="Rachmaninoff", year=1903,
         key="G minor", meter="4/4", extent="the march and part of the middle", palette=["#D99AA8", "#9AA6DC"], motif="steps",
         source=typeset(2001, "2015/09/28", "Joram Berger", "Prelude Op. 23, No. 5", "Muzyka and Gutheil", "CC BY-SA 4.0")),
    dict(id="revolutionary-etude", make=revolutionary, title="Revolutionary Étude", work="Étude in C minor, Op. 10 No. 12", composer="Frédéric Chopin", short="Chopin", year=1833,
         key="C minor", meter="4/4", extent="complete", palette=["#EE9A8E", "#C79BDD"], motif="orbit",
         source=typeset(743, "2018/05/15", "Roland Goretzki", "Etüde c-moll", "Peters, Herrmann Scholtz")),
    dict(id="fantaisie-impromptu", make=fantaisie_impromptu, title="Fantaisie-Impromptu", work="Op. 66", composer="Frédéric Chopin", short="Chopin", year=1834,
         key="C♯ minor", meter="2/2", extent="opening, one middle phrase and coda", palette=["#B9A5F0", "#9FD0E8"], motif="orbit",
         source=typeset(1693, "2009/09/05", "Guy D. Lederfein", "Fantaisie-Impromptu", "Herrmann Scholtz")),
    dict(id="la-campanella", make=la_campanella, title="La Campanella", work="Grandes études de Paganini, S. 141 No. 3", composer="Franz Liszt", short="Liszt", year=1851,
         key="G♯ minor", meter="6/8", extent="excerpt: the theme, a variation and the finale", palette=["#F4E3A8", "#B9D9F4"], motif="rays",
         source=dict(released(6225893, 33306646, "venson72150", "Grandes études de Paganini, No.3", "After Liszt's text"), by="typeset")),
    dict(id="flight-of-the-bumblebee", make=flight_of_the_bumblebee, title="Flight of the Bumblebee", work="The Tale of Tsar Saltan", composer="Nikolai Rimsky-Korsakov", short="Rimsky-Korsakov", year=1900,
         key="A minor", meter="2/4", extent="complete", palette=["#F3DA7E", "#E8B07A"], motif="weave",
         source=released(4413561, 23708136, "AirComposer", "The Flight of the BumbleBee", OWN)),
]

for entry in TRADITIONAL + PIECES:
    entry["make"] = partial(tidy, entry["make"])
