"""Arrangements of twenty-three more piano pieces, most of them Chopin."""
from functools import partial

from chart import CHORDAL, FULL
from classics import hands, lifted, tidy
from encores import BACH, BEETHOVEN, CHOPIN, engraved, passages
from songs import answer, finish, grid, low, sing

TEXT = "After Chopin's text"


def torrent(root):
    notes, total = passages(root, "chopin-op10-04", [(0, 329)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 47)
    # The running notes pass from hand to hand, and the player follows them.
    melody, left = answer(melody, left, 0, total - 5, wait=0.22, clear=0.22)
    finish(melody + inner + left, total, 2)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(1, total - 8, 2, 0.4) + [(total - 8, True), (total - 4, True)],
        bpm=152, shape=[(0, 0.8), (2, 0.96), (16, 1), (64, 0.98), (128, 1.02), (196, 0.97), (201, 0.96), (204, 1), (264, 1), (296, 1.03), (312, 1), (320, 0.94), (324, 0.8), (total, 0.6)],
        breath=0.008, phrase_len=16.0,
        dynamics=[(0, 88), (2, 72), (16, 82), (30, 94), (34, 76), (48, 90), (52, 62), (80, 72), (100, 84), (120, 92), (128, 74), (150, 80), (176, 96), (188, 66), (200, 74), (203, 88),
                  (232, 94), (250, 70), (270, 84), (280, 96), (296, 98), (312, 102), (total, 104)],
        bar=4, offset=1, pulse=1, phrase=8, pickup=1, contour=0.2, alternate=0.3,
        levels=dict(easy=dict(gap=0.74, glide=False), normal=dict(gap=0.19, chord=3), hard=FULL),
        preview=(1, 33), resolve=(37, 44, 49, 56, 61, 64, 68),
    )


def ocean(root):
    notes, total = passages(root, "chopin-op25-12", [(0, 332)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 43)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=grid(0, 328, 4) + [328],
        bpm=150, shape=[(0, 0.86), (6, 0.98), (60, 1), (120, 1.02), (174, 1), (183, 0.92), (188, 1), (240, 1.02), (276, 0.98), (280, 0.96), (300, 1.02), (318, 0.98), (326, 0.84), (total, 0.7)],
        breath=0.014, phrase_len=16.0,
        dynamics=[(0, 88), (24, 80), (32, 86), (52, 94), (64, 76), (96, 70), (120, 66), (144, 82), (168, 94), (184, 90), (216, 78), (232, 74), (252, 92), (266, 98), (280, 90), (300, 94),
                  (320, 100), (total, 104)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.12, alternate=0.3,
        levels=dict(easy=dict(gap=0.76, glide=False), normal=dict(gap=0.19, chord=3), hard=FULL),
        preview=(0, 32), resolve=(36, 43, 48, 55, 60, 64, 67),
    )


def winter_wind(root):
    # The lone theme, the first storm, and everything from the return to the last scale.
    notes, total = passages(root, "chopin-op25-11", [(0, 48), (240, 398)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 45)
    melody, left = answer(melody, left, 0, total - 26, wait=0.45, clear=0.2)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(8, 16, 2, 0.8) + grid(16, 176, 2) + [176, 180, 184, (188, True), (203, True)],
        bpm=132, shape=[(0, 0.5), (7, 0.44), (8, 0.52), (14, 0.44), (15.9, 0.4), (16.3, 0.94), (22, 1), (46, 0.98), (50, 1), (76, 0.96), (80, 0.98), (130, 1), (144, 1.02), (170, 1),
                        (178, 0.9), (183, 0.72), (187, 0.8), (189, 1.3), (200, 1.45), (203, 0.8), (total, 0.6)],
        breath=0.01, phrase_len=8.0, rubato=True,
        dynamics=[(0, 44), (8, 46), (15, 42), (16, 92), (32, 84), (46, 90), (48, 88), (76, 98), (100, 92), (128, 96), (156, 100), (172, 86), (180, 98), (188, 84), (202, 102), (total, 104)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.12, alternate=0.3,
        levels=dict(easy=dict(gap=0.76, glide=False), normal=dict(gap=0.19, chord=3), hard=FULL),
        preview=(14, 46), resolve=(33, 45, 52, 57, 60, 64, 69),
    )


def nocturne_in_c_minor(root):
    # The opening song, the end of the chorale, and its return over the storm.
    notes, total = passages(root, "chopin-op48-1", [(0, 32), (160, 224), (256, 308)])
    storm = 64
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 47)
    under = inner + left
    melody, under = answer(melody, under, 0, 32, wait=0.95, clear=0.4)
    melody, under = answer(melody, under, storm, 144, wait=0.32, clear=0.15)
    finish(melody + under, total, 3)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=grid(0, 32, 2) + grid(32, storm, 1) + grid(storm, 136, 2) + [136, 140, 144],
        bpm=84, shape=[(0, 0.6), (15, 0.6), (30, 0.58), (31.5, 0.5), (33, 0.68), (48, 0.76), (60, 0.72), (63, 0.6), (storm + 1, 0.94), (90, 0.98), (110, 1.04), (124, 1), (131, 0.84),
                       (136, 0.76), (140, 0.62), (144, 0.52), (total, 0.45)],
        breath=0.03, phrase_len=8.0, rubato=True,
        dynamics=[(0, 58), (12, 64), (24, 60), (31, 50), (32, 72), (44, 94), (54, 98), (62, 62), (storm, 52), (84, 68), (96, 74), (108, 88), (122, 92), (132, 66), (138, 48), (total, 36)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.3,
        levels=dict(easy=dict(gap=0.8, glide=False), normal=dict(gap=0.21, chord=2, chord_gap=0.42), hard=FULL),
        preview=(48, 78), resolve=(36, 43, 48, 55, 60, 63, 67),
    )


def pathetique_adagio(root):
    # The theme twice, then its last and warmest return with the coda.
    notes, total = passages(root, "beethoven-op13", [(1730, 1762), (1846, 1876)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right, overlap=0.2)
    low(left, 46)
    melody, under = answer(melody, inner + left, 0, total - 1.5, wait=0.23, clear=0.15)
    finish(melody + under, total, 3)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=grid(0, total - 1, 1) + [total - 1],
        bpm=33, shape=[(0, 0.96), (15, 0.98), (31, 0.94), (33, 1.02), (46, 1), (56, 0.96), (60, 0.8), (total, 0.62)],
        breath=0.03, phrase_len=8.0,
        dynamics=[(0, 54), (5, 62), (15, 52), (17, 62), (22, 70), (31, 56), (33, 64), (38, 72), (46, 56), (51, 72), (54, 54), (58, 50), (total, 36)],
        bar=2, offset=0, pulse=0.5, phrase=4, pickup=0, contour=0.3,
        levels=dict(easy=dict(gap=0.8, glide=False), normal=dict(gap=0.3, chord=3, chord_gap=0.5), hard=FULL),
        preview=(0, 8), resolve=(32, 44, 51, 56, 60, 63, 68),
    )


def waltz_in_a_minor(root):
    notes, total = passages(root, "chopin-b150", [(0, 240)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 50)
    melody, left = answer(melody, left, 0, total - 3, wait=0.95, clear=0.4)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=[(0, False)] + grid(1, total, 3),
        bpm=130, shape=[(0, 0.8), (3, 0.94), (22, 0.9), (25, 0.98), (46, 0.94), (50, 1), (61, 0.92), (66, 1.02), (71, 0.9), (74, 1), (93, 0.88), (98, 0.96), (119, 0.88), (122, 1.03),
                        (142, 0.9), (146, 0.95), (167, 0.88), (170, 1.03), (190, 0.9), (195, 0.95), (222, 0.92), (234, 0.82), (total, 0.6)],
        breath=0.025, phrase_len=12.0, rubato=True,
        dynamics=[(0, 54), (12, 60), (24, 52), (36, 62), (49, 68), (62, 78), (72, 60), (86, 80), (96, 54), (120, 72), (143, 58), (168, 74), (192, 52), (223, 62), (total, 42)],
        bar=3, offset=1, pulse=1, phrase=12, pickup=1, contour=0.35,
        levels=dict(easy=dict(gap=0.78, glide=False), normal=dict(gap=0.21, chord=2, chord_gap=0.42), hard=FULL),
        preview=(0, 34), resolve=(33, 45, 52, 57, 60, 64, 69),
    )


def minute_waltz(root):
    notes, total = passages(root, "chopin-op64-1", [(0, 420)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 50)
    melody, left = answer(melody, left, 0, total - 3, wait=0.95, clear=0.4)
    finish(melody + inner + left, total, 2.5)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(12, total - 3, 3, 0.75) + [(total - 3, True)],
        bpm=250, shape=[(0, 0.72), (9, 0.92), (14, 1), (106, 1.02), (108, 0.96), (180, 0.94), (184, 0.84), (240, 0.82), (246, 0.86), (252, 0.8), (276, 0.9), (290, 1), (390, 1.03), (404, 0.96),
                        (408, 0.98), (414, 0.9), (total, 0.66)],
        breath=0.014, phrase_len=24.0,
        dynamics=[(0, 58), (12, 64), (48, 74), (60, 60), (108, 70), (144, 76), (180, 62), (184, 56), (216, 66), (250, 52), (280, 60), (300, 66), (348, 76), (396, 72), (408, 84), (total, 66)],
        bar=3, offset=0, pulse=1, phrase=12, pickup=0, contour=0.25, alternate=0.3,
        levels=dict(easy=dict(gap=0.72, glide=False), normal=dict(gap=0.2, chord=2, chord_gap=0.4), hard=FULL),
        preview=(12, 72), resolve=(37, 44, 49, 56, 61, 65, 68),
    )


def gnossienne(root):
    notes, total = passages(root, "satie-gnossienne-1", [(0, 36), (72, 88), (104, 128), (152, 168), (184, 214)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 47)
    melody, under = answer(melody, inner + left, 0, total - 4, wait=0.45, clear=0.3)
    finish(melody + under, total, 3)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=grid(0, total, 4),
        bpm=70, shape=[(0, 0.94), (14, 1), (34, 0.94), (38, 1.02), (50, 0.96), (54, 1.04), (74, 0.95), (78, 1), (92, 0.95), (108, 0.94), (total - 4, 0.8), (total, 0.7)],
        breath=0.03, phrase_len=8.0,
        dynamics=[(0, 52), (16, 58), (34, 48), (37, 72), (43, 46), (45, 70), (52, 56), (66, 52), (77, 70), (90, 48), (94, 50), (108, 64), (total, 36)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.25,
        levels=dict(easy=dict(gap=1.5, glide=False), normal=dict(gap=0.3, chord=3, chord_gap=0.6), hard=dict(FULL, chord_space=1.1)),
        preview=(0, 20), resolve=(33, 45, 52, 57, 60, 64),
    )


def hungarian_dance(root):
    notes, total = passages(root, "brahms-hungarian-dance-5", [(0, 284)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 46)
    melody, left = answer(melody, left, 0, total - 4, wait=0.45, clear=0.2)
    finish(melody + inner + left, total, 2)
    middle = [(152 + 16 * i + 8 * j + a, f) for i in range(2) for j in range(2) for a, f in ((0.5, 0.66), (3.5, 0.72), (4.5, 1.02), (7.5, 0.98))]
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, total - 4, 2, 0.55) + [(total - 4, True)],
        bpm=148, shape=[(0, 0.86), (8, 0.96), (47, 0.98), (49, 0.9), (54, 0.96), (62, 0.9), (64, 0.94), (70, 1), (87, 0.94), (88, 0.62), (91.5, 0.56), (92.5, 1.04), (95.5, 1), (96.5, 0.94), (102, 1),
                        (119, 0.94), (120, 0.62), (123.5, 0.56), (124.5, 1.04), (128, 1.1), (151, 1.08)] + middle
                       + [(184.5, 0.84), (192, 0.96), (199, 0.96), (201, 0.92), (216, 0.95), (239, 0.94), (240, 0.62), (243.5, 0.56), (244.5, 1.04), (248, 0.96), (271, 0.94), (272, 0.62), (275.5, 0.56),
                          (276.5, 1.08), (281, 1.08), (total, 0.84)],
        breath=0.006, phrase_len=16.0, rubato=True,
        dynamics=[(0, 78), (15, 72), (32, 84), (47, 78), (48, 86), (62, 94), (64, 92), (86, 86), (88, 58), (92, 92), (96, 88), (118, 82), (120, 56), (124, 96), (128, 98), (151, 94), (152, 62), (156, 76),
                  (160, 64), (164, 82), (168, 62), (172, 76), (176, 66), (180, 84), (184, 78), (200, 90), (216, 94), (238, 86), (240, 56), (244, 94), (270, 86), (272, 56), (276, 98), (total, 104)],
        bar=2, offset=0, pulse=1, phrase=8, pickup=0, contour=0.2,
        levels=dict(easy=dict(gap=0.7, glide=False), normal=dict(gap=0.2, chord=3, chord_gap=0.4), hard=CHORDAL),
        preview=(0, 34), resolve=(31, 43, 50, 55, 58, 62, 67),
    )


def sugar_plum(root):
    notes, total = passages(root, "tchaikovsky-sugar-plum", [(0, 104)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 47)
    melody, left = answer(melody, left, 0, total - 1, wait=0.45, clear=0.2)
    finish(melody + inner + left, total, 2)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, total - 1, 1, 0.35),
        bpm=70, shape=[(0, 0.98), (31, 1), (62, 1), (71, 0.94), (73, 1), (100, 1), (total - 1, 0.96), (total, 0.9)],
        breath=0.008, phrase_len=8.0,
        dynamics=[(0, 48), (8, 58), (24, 60), (40, 56), (56, 64), (63, 76), (66, 54), (71, 68), (72, 60), (88, 56), (100, 50), (total - 1, 72), (total, 72)],
        bar=2, offset=0, pulse=1, phrase=4, pickup=0, contour=0.12, triples=0.13,
        levels=dict(easy=dict(gap=0.78, glide=False), normal=dict(gap=0.21, chord=3, chord_gap=0.42), hard=FULL),
        preview=(8, 26), resolve=(40, 47, 52, 59, 64, 67, 71),
    )


def tempest(root):
    # The exposition, then the last return of the theme.
    notes, total = passages(root, "beethoven-op31-2-finale", [(0, 141.75), (666.75, 739.25)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right, overlap=0.3)
    low(left, 48)
    melody, under = answer(melody, inner + left, 0, total - 1, wait=0.23, clear=0.2)
    finish(melody + under, total, 2)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=[(0, False)] + lifted(0.75, total - 2, 1.5, 0.7) + [(total - 2, True)],
        bpm=98, shape=[(0, 0.86), (3, 0.98), (40, 1), (64, 1.02), (110, 1), (138, 0.98), (141, 0.9), (145, 1), (180, 1), (206, 0.98), (total - 2, 0.9), (total, 0.8)],
        breath=0.012, phrase_len=6.0,
        dynamics=[(0, 58), (11, 66), (22, 60), (34, 74), (42, 88), (48, 80), (62, 86), (66, 72), (78, 88), (98, 78), (102, 66), (117, 90), (128, 84), (135, 66), (141, 56), (155, 90), (172, 88), (188, 74),
                  (192, 60), (206, 62), (total, 46)],
        bar=1.5, offset=0.75, pulse=0.5, phrase=6, pickup=0.75, contour=0.25,
        levels=dict(easy=dict(gap=0.74, glide=False), normal=dict(gap=0.21, chord=4, chord_gap=0.4), hard=FULL),
        preview=(0, 24.75), resolve=(38, 45, 50, 57, 62, 65, 69),
    )


def mazeppa(root):
    # The opening ride, the last variation and the hero's return in D major.
    notes, total = passages(root, "liszt-mazeppa", [(0.5, 112.5), (588, 668), (732, 768)])
    late, last = 112, 192
    right, left = hands(notes, right=0, left=1)
    left += [n for n in notes if n.track == 2]
    melody, inner = sing(right, overlap=0.4)
    low(left, 46)
    melody, under = answer(melody, inner + left, 0, total - 6, wait=0.23, clear=0.2)
    finish(melody + under, total, 3)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=[0, 4, 8, 12, (16, True), 20, 28, 32] + grid(36, late, 1) + grid(late, last, 1) + grid(last, 224, 2) + [224, 228],
        bpm=116, shape=[(0, 0.8), (14, 0.7), (17, 0.95), (19.5, 0.95), (21, 0.8), (31, 0.86), (35, 0.76), (37, 0.94), (60, 0.98), (104, 1), (108, 0.8), (111, 0.8), (late + 1, 0.96), (170, 1), (186, 0.94), (191, 0.72),
                        (last + 1, 0.86), (214, 0.84), (222, 0.7), (total, 0.56)],
        breath=0.01, phrase_len=8.0, rubato=True,
        dynamics=[(0, 92), (15, 98), (18, 66), (24, 76), (34, 98), (36, 92), (60, 88), (76, 90), (104, 100), (111, 96), (late, 86), (140, 94), (170, 98), (191, 100), (last, 98), (total, 106)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.15, alternate=0.3,
        levels=dict(easy=dict(gap=0.76, glide=False), normal=dict(gap=0.21, chord=3, chord_gap=0.42), hard=CHORDAL),
        preview=(34, 66), resolve=(38, 45, 50, 57, 62, 66, 69),
    )


def sonata_in_c(root):
    notes, total = passages(root, "mozart-k545", [(0, 112), (224, 404)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 50)
    melody, left = answer(melody, left, 0, total - 4, wait=0.45, clear=0.2)
    finish(melody + inner + left, total, 1.5)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, total - 4, 2, 0.3) + [(total - 4, True)],
        bpm=138, shape=[(0, 0.98), (44, 1), (47, 0.95), (50, 1), (100, 1), (111, 0.95), (114, 1), (163, 0.98), (166, 1), (276, 1), (total - 4, 0.94), (total, 0.84)],
        breath=0.008, phrase_len=16.0,
        dynamics=[(0, 60), (16, 66), (32, 72), (47, 78), (52, 58), (72, 68), (88, 74), (99, 82), (110, 76), (114, 68), (132, 78), (150, 70), (164, 60), (180, 68), (204, 74), (226, 78), (232, 58), (252, 68),
                  (270, 76), (280, 84), (total, 82)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.2, triples=0.13,
        levels=dict(easy=dict(gap=0.7, glide=False), normal=dict(gap=0.2, chord=3, chord_gap=0.4), hard=FULL),
        preview=(0, 32), resolve=(36, 43, 48, 55, 60, 64, 67),
    )


def invention(root):
    notes, total = passages(root, "bach-bwv784", [(0, 100)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 45)
    melody, left = answer(melody, left, 0, total - 2, wait=0.23, clear=0.2)
    finish(melody + inner + left, total, 1.5)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=[(0, False)],
        bpm=76, shape=[(0, 0.97), (24, 1), (48, 1), (94, 0.98), (97, 0.9), (total, 0.72)], breath=0.012, phrase_len=8.0,
        dynamics=[(0, 66), (12, 72), (24, 68), (40, 76), (50, 66), (64, 72), (72, 80), (88, 76), (total, 82)],
        bar=4, offset=0, pulse=1, phrase=4, pickup=0, contour=0.3,
        levels=dict(easy=dict(gap=0.72, glide=False), normal=dict(gap=0.3, chord=3, chord_gap=0.5), hard=FULL),
        preview=(0, 22), resolve=(33, 45, 52, 57, 60, 64, 69),
    )


def minuet(root):
    notes, total = passages(root, "petzold-minuet", [(0, 192)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 50)
    melody, left = answer(melody, left, 0, total - 3, wait=0.95, clear=0.4)
    finish(melody + inner + left, total, 2)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, total - 3, 3, 0.35) + [(total - 3, True)],
        bpm=126, shape=[(0, 0.98), (22, 0.97), (25, 1), (46, 0.95), (49, 1), (94, 0.94), (97, 1), (142, 0.95), (145, 1), (184, 0.96), (total, 0.78)], breath=0.012, phrase_len=24.0,
        dynamics=[(0, 64), (24, 58), (46, 66), (48, 72), (72, 60), (94, 66), (96, 74), (120, 62), (142, 68), (144, 68), (168, 58), (184, 70), (total, 64)],
        bar=3, offset=0, pulse=1, phrase=12, pickup=0, contour=0.3,
        levels=dict(easy=dict(gap=0.85, glide=False), normal=dict(gap=0.22, chord=3, chord_gap=0.44), hard=FULL),
        preview=(0, 24), resolve=(31, 43, 50, 55, 59, 62, 67),
    )


def prelude_in_e_minor(root):
    notes, total = passages(root, "chopin-op28-04", [(0, 100.8)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 45)
    melody, left = answer(melody, left, 1, 92, wait=0.45, clear=0.3)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=[(0, False), 1] + grid(3, 89, 2) + [89, (91.5, False), 93, 95, 97],
        bpm=58, shape=[(0, 0.86), (2, 0.96), (30, 0.98), (45, 0.9), (50, 0.98), (62, 1.12), (68, 1.1), (73, 0.94), (84, 0.88), (89, 0.96), (92, 0.9), (94, 0.74), (total, 0.62)],
        breath=0.035, phrase_len=8.0,
        dynamics=[(0, 54), (16, 58), (36, 52), (47, 58), (50, 56), (60, 70), (65, 88), (70, 66), (80, 50), (89, 40), (93, 42), (total, 34)],
        bar=4, offset=1, pulse=1, phrase=8, pickup=1, contour=0.35,
        levels=dict(easy=dict(gap=0.9, glide=False), normal=dict(gap=0.45, chord=4, chord_gap=0.8), hard=dict(FULL, chord_space=1.1)),
        preview=(0, 21), resolve=(28, 40, 47, 52, 55, 59, 64),
    )


def nocturne_in_e_minor(root):
    # The first song, then the reprise and its close in E major.
    notes, total = passages(root, "chopin-op72-1", [(0, 36), (120, 227)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 45)
    melody, under = answer(melody, inner + left, 0, total - 3, wait=0.32, clear=0.15)
    finish(melody + under, total, 3)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=grid(0, total - 3, 2) + [total - 3],
        bpm=68, shape=[(0, 0.88), (4, 0.94), (30, 0.94), (35, 0.86), (38, 0.96), (56, 1), (62, 0.96), (68, 1), (84, 0.94), (100, 0.98), (124, 0.92), (136, 0.8), (total, 0.6)],
        breath=0.035, phrase_len=8.0, rubato=True,
        dynamics=[(0, 48), (4, 60), (20, 66), (32, 54), (37, 70), (46, 80), (56, 94), (66, 88), (76, 78), (83, 56), (86, 62), (108, 66), (120, 50), (total, 34)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.3,
        levels=dict(easy=dict(gap=0.82, glide=False), normal=dict(gap=0.27, chord=3, chord_gap=0.5), hard=FULL),
        preview=(3, 25), resolve=(28, 40, 47, 52, 56, 59, 64),
    )


def nocturne_in_d_flat(root):
    # The opening leads straight into the last statement, its climax and the coda.
    notes, total = passages(root, "chopin-op27-2", [(0, 12), (144, 174), (183, 231)])
    coda = 42
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 46)
    melody, under = answer(melody, inner + left, 0, total - 9, wait=0.23, clear=0.15)
    finish(melody + under, total, 3)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=grid(0, 12, 3) + grid(12, coda, 1.5) + grid(coda, total - 6, 3) + [total - 6, total - 3],
        bpm=44, shape=[(0, 0.92), (4, 0.98), (18, 1), (21, 0.92), (26, 1.02), (38, 0.96), (41, 0.86), (coda + 1, 1), (72, 1), (80, 0.92), (total - 6, 0.78), (total, 0.66)],
        breath=0.04, phrase_len=6.0, rubato=True,
        dynamics=[(0, 46), (3, 58), (12, 60), (18, 78), (23, 92), (25, 62), (32, 72), (40, 54), (coda, 56), (54, 60), (68, 66), (78, 50), (total, 34)],
        bar=3, offset=0, pulse=1.5, phrase=6, pickup=0, contour=0.3,
        levels=dict(easy=dict(gap=0.85, glide=False), normal=dict(gap=0.31, chord=3, chord_gap=0.55), hard=FULL),
        preview=(0, 15), resolve=(37, 44, 49, 56, 61, 65, 68),
    )


def ballade_no_4(root):
    # The introduction and theme, the hushed chords, and the coda.
    notes, total = passages(root, "chopin-op52", [(0, 66), (612, 630), (639, 726)])
    hush, coda = 66, 84
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 46)
    melody, left = answer(melody, left, 0, hush, wait=0.45, clear=0.2)
    melody, left = answer(melody, left, coda, total - 9, wait=0.45, clear=0.2)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=grid(0, 21, 3) + grid(21, hush, 1.5) + grid(hush, coda, 3) + grid(coda, total - 12, 1.5) + [total - 12, total - 9, total - 6, total - 3],
        bpm=104, shape=[(0, 0.58), (14, 0.62), (20, 0.52), (22, 0.6), (36, 0.66), (56, 0.64), (65, 0.52), (hush, 0.5), (72, 0.66), (81, 0.62), (83.9, 0.6), (coda + 0.4, 0.92), (96, 1), (130, 1), (150, 1.04),
                        (158, 0.92), (162, 0.72), (165, 0.6), (total, 0.5)],
        breath=0.02, phrase_len=6.0, rubato=True,
        dynamics=[(0, 48), (18, 40), (22, 52), (36, 60), (54, 54), (65, 60), (hush, 96), (68, 84), (69, 42), (coda - 1, 36), (coda, 92), (98, 86), (108, 90), (120, 84), (135, 94), (150, 98), (total, 104)],
        bar=3, offset=0, pulse=1.5, phrase=6, pickup=0, contour=0.3,
        levels=dict(easy=dict(gap=0.8, glide=False), normal=dict(gap=0.21, chord=3, chord_gap=0.42), hard=FULL),
        preview=(coda, 118), resolve=(29, 41, 48, 53, 56, 60, 65),
    )


def funeral_march(root):
    # The march, half of the song at its center, and the march again as it fades.
    notes, total = passages(root, "chopin-op35", [(2364, 2444), (2484, 2516), (2764, 2796)])
    song, again = 80, 112
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 46)
    melody, left = answer(melody, left, 0, song, wait=0.9, clear=0.4)
    melody, left = answer(melody, left, song, again, wait=0.45, clear=0.2)
    melody, left = answer(melody, left, again, total - 2, wait=0.9, clear=0.4)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, song, 1, 0.8) + grid(song, again, 2) + lifted(again, total - 4, 1, 0.8) + [(total - 4, True)],
        bpm=64, shape=[(0, 0.94), (56, 0.98), (78, 0.92), (song + 1, 0.98), (again - 1, 0.88), (again + 1, 0.96), (total - 8, 0.9), (total, 0.72)],
        breath=0.012, phrase_len=8.0,
        dynamics=[(0, 46), (16, 56), (24, 72), (32, 58), (40, 74), (54, 66), (60, 88), (66, 94), (74, 74), (song - 1, 56), (song, 46), (100, 56), (again - 1, 42), (again, 80), (120, 94), (130, 68), (total, 40)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.25,
        levels=dict(easy=dict(gap=0.85, glide=False), normal=dict(gap=0.23, chord=3, chord_gap=0.46), hard=CHORDAL),
        preview=(0, 20), resolve=(34, 41, 46, 53, 58, 61, 65),
    )


def grande_valse(root):
    notes, total = passages(root, "chopin-op18", [(0, 108), (204, 300), (444, 492), (780, 804), (900, 1161)])
    flat, warm, call, home, stop = 156, 204, 252, 276, 312
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 50)
    melody, left = answer(melody, left, 0, total - 4, wait=0.95, clear=0.4)
    finish(melody + inner + left, total, 2.5)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=[(0, False)] + lifted(12, stop, 3, 0.75) + lifted(stop + 3, stop + 15, 3, 0.75) + lifted(stop + 18, total - 6, 3, 0.8) + [(total - 6, True)],
        bpm=244, shape=[(0, 0.86), (10, 0.96), (14, 1), (106, 0.98), (120, 1.02), (flat - 1, 0.96), (flat + 3, 0.98), (warm - 2, 0.94), (warm + 3, 0.9), (call - 2, 0.9), (call + 2, 0.96), (home, 0.92),
                        (home + 6, 1), (stop - 3, 1), (stop + 1, 1), (stop + 20, 0.98), (420, 1.03), (490, 1.05), (520, 1.02), (total - 8, 0.94), (total, 0.8)],
        breath=0.012, phrase_len=24.0,
        dynamics=[(0, 84), (11, 72), (12, 66), (36, 60), (60, 72), (106, 66), (108, 76), (130, 84), (flat, 58), (warm - 1, 62), (warm, 66), (call - 1, 74), (call, 58), (home - 1, 86), (home, 76), (stop, 80),
                  (stop + 18, 48), (380, 70), (410, 84), (440, 66), (470, 82), (500, 94), (total - 12, 68), (total, 54)],
        bar=3, offset=0, pulse=1, phrase=12, pickup=0, contour=0.25,
        levels=dict(easy=dict(gap=0.72, glide=False), normal=dict(gap=0.2, chord=3, chord_gap=0.4), hard=FULL),
        preview=(12, 72), resolve=(39, 46, 51, 58, 63, 67, 70),
    )


def waltz_in_e_minor(root):
    notes, total = passages(root, "chopin-b56", [(0, 145), (265, 361), (505, 595)])
    major, again, coda = 145, 241, 265
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 50)
    melody, left = answer(melody, left, 0, total - 5, wait=0.95, clear=0.4)
    finish(melody + inner + left, total, 2.5)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=[(0, False)] + lifted(1, total - 10, 3, 0.8) + [(total - 10, True), (total - 4, True)],
        bpm=204, shape=[(0, 0.8), (3, 1), (20, 0.98), (24, 0.8), (27, 0.96), (46, 0.94), (52, 1), (71, 0.92), (74, 0.98), (96, 0.96), (100, 1.02), (120, 0.92), (124, 0.98), (143, 0.88), (major + 2, 0.78),
                        (190, 0.8), (238, 0.72), (again + 2, 0.98), (coda, 1), (total - 20, 1.06), (total - 12, 0.98), (total, 0.9)],
        breath=0.022, phrase_len=24.0, rubato=True,
        dynamics=[(0, 58), (16, 82), (23, 84), (25, 62), (48, 70), (70, 62), (74, 58), (97, 84), (120, 64), (144, 58), (major, 60), (190, 70), (238, 52), (again, 66), (272, 78), (290, 94), (306, 98), (314, 72),
                  (318, 88), (total, 98)],
        bar=3, offset=1, pulse=1, phrase=12, pickup=1, contour=0.3, alternate=0.3,
        levels=dict(easy=dict(gap=0.76, glide=False), normal=dict(gap=0.2, chord=2, chord_gap=0.4), hard=FULL),
        preview=(1, 49), resolve=(28, 40, 47, 52, 55, 59, 64),
    )


def military_polonaise(root):
    notes, total = passages(root, "chopin-op40-1", [(0, 120), (240, 312)])
    trio, home = 72, 120
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 47)
    melody, left = answer(melody, left, 0, total - 3, wait=0.45, clear=0.2)
    finish(melody + inner + left, total, 2)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, total - 1, 1, 0.6),
        bpm=100, shape=[(0, 0.94), (3, 1), (22, 0.96), (25, 1), (46, 0.94), (49, 1), (70, 0.96), (trio + 1, 1), (116, 0.98), (home - 0.5, 0.88), (home + 1, 0.98), (142, 0.96), (166, 0.94), (169, 1), (total - 3, 0.9), (total, 0.76)],
        breath=0.006, phrase_len=12.0,
        dynamics=[(0, 92), (22, 96), (24, 88), (36, 98), (46, 92), (48, 96), (70, 98), (trio, 90), (96, 94), (home - 1, 98), (home, 98), (142, 98), (156, 100), (total, 104)],
        bar=3, offset=0, pulse=1, phrase=6, pickup=0, contour=0.15, triples=0.17,
        levels=dict(easy=dict(gap=0.7, glide=False), normal=dict(gap=0.21, chord=3, chord_gap=0.42), hard=CHORDAL),
        preview=(0, 24), resolve=(33, 45, 52, 57, 61, 64, 69),
    )


FIRST_EDITIONS = dict(
    site="The Fryderyk Chopin Institute", title="First Editions of Fryderyk Chopin’s Music", url="https://github.com/pl-wnifc/humdrum-chopin-first-editions", ref="First editions, 040-1a-BH-001",
    editor="The Fryderyk Chopin Institute", edition="Breitkopf & Härtel", by="typeset", license="CC BY 4.0", licenseUrl="https://creativecommons.org/licenses/by/4.0/")

PIECES = [
    dict(id="torrent-etude", make=torrent, title="Torrent Étude", work="Étude in C♯ minor, Op. 10 No. 4", composer=CHOPIN, short="Chopin", year=1833,
         key="C♯ minor", meter="4/4", extent="complete", palette=["#7FA6EE", "#E58FA6"], motif="weave",
         source=engraved(5820504, 33306646, "venson72150", "Étude Op. 10 No. 4", TEXT)),
    dict(id="ocean-etude", make=ocean, title="Ocean Étude", work="Étude in C minor, Op. 25 No. 12", composer=CHOPIN, short="Chopin", year=1837,
         key="C minor", meter="4/4", extent="complete", palette=["#7CC4D8", "#8C9BE0"], motif="tide",
         source=engraved(3884596, 1985431, "jgutheil", "Etude Op. 25 No. 12", TEXT)),
    dict(id="winter-wind-etude", make=winter_wind, title="Winter Wind Étude", work="Étude in A minor, Op. 25 No. 11", composer=CHOPIN, short="Chopin", year=1837,
         key="A minor", meter="4/4", extent="the opening, the return and the ending", palette=["#C9E2F2", "#9A9CD8"], motif="weave",
         source=engraved(6033733, 33306646, "venson72150", "Étude Op. 25 No. 11", TEXT)),
    dict(id="nocturne-c-minor", make=nocturne_in_c_minor, title="Nocturne in C minor", work="Op. 48 No. 1", composer=CHOPIN, short="Chopin", year=1841,
         key="C minor", meter="4/4", extent="the opening, part of the chorale and its return", palette=["#8E93CC", "#D69BB0"], motif="moon",
         source=engraved(6224476, 33306646, "venson72150", "Nocturne Op. 48 No. 1", TEXT)),
    dict(id="pathetique-second", make=pathetique_adagio, title="Pathétique, 2nd movement", work="Sonata No. 8, Op. 13, Adagio cantabile", composer=BEETHOVEN, short="Beethoven", year=1799,
         key="A♭ major", meter="2/4", extent="the theme, its last return and the ending", palette=["#EBCFB0", "#C3B3E2"], motif="moon",
         source=engraved(6428530, 3797871, "Y.Murakami@TYO", "Piano Sonata No. 8", "After Beethoven's text")),
    dict(id="waltz-a-minor", make=waltz_in_a_minor, title="Waltz in A minor", work="B. 150", composer=CHOPIN, short="Chopin", year=1845,
         key="A minor", meter="3/4", extent="complete", palette=["#BCD0C4", "#D8B4C8"], motif="orbit",
         source=engraved(6237086, 30544023, "Robo Ulbricht", "Waltz in A minor", TEXT)),
    dict(id="minute-waltz", make=minute_waltz, title="Minute Waltz", work="Waltz in D♭ major, Op. 64 No. 1", composer=CHOPIN, short="Chopin", year=1847,
         key="D♭ major", meter="3/4", extent="complete", palette=["#F5E1A4", "#F0B0C0"], motif="orbit",
         source=engraved(5305991, 18424101, "RF2006", "Waltz Op. 64 No. 1", TEXT)),
    dict(id="gnossienne-no-1", make=gnossienne, title="Gnossienne No. 1", work="Trois Gnossiennes", composer="Erik Satie", short="Satie", year=1893,
         key="A minor, moved from F minor", meter="Free time", extent="each theme once, and the ending", palette=["#D8C7A6", "#94A9BE"], motif="moon",
         source=engraved(5179301, 22713506, "Didier RAZON", "Gnossienne No. 1", "After Satie's text")),
    dict(id="hungarian-dance-no-5", make=hungarian_dance, title="Hungarian Dance No. 5", work="WoO 1 No. 5", composer="Johannes Brahms", short="Brahms", year=1869,
         key="G minor", meter="2/4", extent="complete", palette=["#EE9A7C", "#E9CF86"], motif="rays",
         source=engraved(6170806, 30572986, "PDScores", "Hungarian Dance No. 5", "After Brahms's text")),
    dict(id="sugar-plum-fairy", make=sugar_plum, title="Dance of the Sugar Plum Fairy", work="The Nutcracker, Op. 71", composer="Pyotr Ilyich Tchaikovsky", short="Tchaikovsky", year=1892,
         key="E minor", meter="2/4", extent="complete", palette=["#E8C2EE", "#B4E4DE"], motif="steps",
         source=engraved(1270291, 4541811, "rketchum", "Dance of the Sugar Plum Fairy", "After Tchaikovsky's score", "Public Domain")),
    dict(id="tempest-third", make=tempest, title="Tempest, 3rd movement", work="Sonata No. 17, Op. 31 No. 2, Allegretto", composer=BEETHOVEN, short="Beethoven", year=1802,
         key="D minor", meter="3/8", extent="the first part and the ending", palette=["#8FB4C8", "#B29AD6"], motif="weave",
         source=engraved(6360575, 30572986, "PDScores", "Sonata Op. 31 No. 2, 3rd movement", "After Beethoven's text")),
    dict(id="mazeppa", make=mazeppa, title="Mazeppa", work="Transcendental Étude No. 4, S. 139", composer="Franz Liszt", short="Liszt", year=1852,
         key="D minor", meter="4/4", extent="the first ride, the last one and the ending", palette=["#E88C7A", "#B9A0C8"], motif="rays",
         source=engraved(2221471, 1397281, "mooing", "Mazeppa", "After Liszt's text")),
    dict(id="mozart-sonata-in-c", make=sonata_in_c, title="Sonata in C", work="Piano Sonata No. 16, K. 545, first movement", composer="Wolfgang Amadeus Mozart", short="Mozart", year=1788,
         key="C major", meter="4/4", extent="the first movement, without repeats", palette=["#F6D9B4", "#A9D8C8"], motif="steps",
         source=engraved(539, 5, "Nicolas", "Piano Sonata No. 16, Allegro", "After Mozart's text")),
    dict(id="invention-no-13", make=invention, title="Invention No. 13", work="Invention in A minor, BWV 784", composer=BACH, short="Bach", year=1723,
         key="A minor", meter="4/4", extent="complete", palette=["#A8CDB2", "#C9BE92"], motif="weave",
         source=engraved(5650629, 11652586, "BreezePiano", "Invention No. 13", "After Bach's text")),
    dict(id="minuet-in-g", make=minuet, title="Minuet in G", work="BWV Anh. 114, once credited to Bach", composer="Christian Petzold", short="Petzold", year=1725,
         key="G major", meter="3/4", extent="complete", palette=["#D6E6B0", "#F2C9B8"], motif="steps",
         source=engraved(53447, 35348, "Andre Laubner", "Menuet in G major", "After the Notebook for Anna Magdalena Bach", "Public Domain")),
    dict(id="prelude-e-minor", make=prelude_in_e_minor, title="Prelude in E minor", work="Op. 28 No. 4", composer=CHOPIN, short="Chopin", year=1839,
         key="E minor", meter="2/2", extent="complete", palette=["#A7B3C6", "#B79FC0"], motif="tide",
         source=engraved(6261482, 33306646, "venson72150", "Prelude Op. 28 No. 4", TEXT)),
    dict(id="nocturne-e-minor", make=nocturne_in_e_minor, title="Nocturne in E minor", work="Op. 72 No. 1", composer=CHOPIN, short="Chopin", year=1827,
         key="E minor", meter="4/4", extent="the opening, the reprise and the ending", palette=["#93A8D8", "#A8D0CC"], motif="moon",
         source=engraved(5037212, 24069, "hmscomp", "Nocturne Op. 72 No. 1", TEXT)),
    dict(id="nocturne-d-flat", make=nocturne_in_d_flat, title="Nocturne in D♭ major", work="Op. 27 No. 2", composer=CHOPIN, short="Chopin", year=1836,
         key="D♭ major", meter="6/8", extent="the theme, the last climax and the ending", palette=["#F0CFDC", "#A9BEEC"], motif="moon",
         source=engraved(4910730, 24069, "hmscomp", "Nocturne Op. 27 No. 2", TEXT)),
    dict(id="ballade-no-4", make=ballade_no_4, title="Ballade No. 4", work="Ballade in F minor, Op. 52", composer=CHOPIN, short="Chopin", year=1842,
         key="F minor", meter="6/8", extent="the opening theme and the coda", palette=["#8FA2C4", "#E0A894"], motif="tide",
         source=engraved(970761, 24069, "hmscomp", "Ballade No. 4", TEXT)),
    dict(id="funeral-march", make=funeral_march, title="Funeral March", work="Sonata No. 2, Op. 35, third movement", composer=CHOPIN, short="Chopin", year=1839,
         key="B♭ minor", meter="4/4", extent="the march and part of the trio", palette=["#9C9CB4", "#C4A0A0"], motif="steps",
         source=engraved(5649694, 3797871, "Y.Murakami@TYO", "Piano Sonata No. 2", TEXT)),
    dict(id="grande-valse-brillante", make=grande_valse, title="Grande valse brillante", work="Waltz in E♭ major, Op. 18", composer=CHOPIN, short="Chopin", year=1833,
         key="E♭ major", meter="3/4", extent="the main themes and the coda", palette=["#F7CBA0", "#C8A8EA"], motif="orbit",
         source=engraved(5833250, 50070, "Caters", "Grande Valse Brillante", TEXT)),
    dict(id="waltz-e-minor", make=waltz_in_e_minor, title="Waltz in E minor", work="B. 56, published after his death", composer=CHOPIN, short="Chopin", year=1830,
         key="E minor", meter="3/4", extent="the main themes and the coda", palette=["#A6DCD6", "#C2A0D8"], motif="orbit",
         source=engraved(519196, 1092661, "Inna Xyez", "Waltz in E minor", TEXT)),
    dict(id="military-polonaise", make=military_polonaise, title="Military Polonaise", work="Polonaise in A major, Op. 40 No. 1", composer=CHOPIN, short="Chopin", year=1838,
         key="A major", meter="3/4", extent="the theme, part of the trio and the return", palette=["#F0A088", "#EFD894"], motif="rays",
         source=FIRST_EDITIONS),
]

for entry in PIECES:
    entry["make"] = partial(tidy, entry["make"])
