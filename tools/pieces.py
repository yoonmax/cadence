"""Musical decisions for each piece: passages, voices, tempo, dynamics, pedal and chart feel."""
from dataclasses import replace

from score import load, skyline, splice
import classics
from songs import SONGS

PP, P, MP, MF, F, FF = 40, 50, 61, 71, 83, 94


def locate(segments):
    """Map a beat in the published score to a beat in the excerpt."""
    def at(src):
        cursor = 0.0
        for start, stop in segments:
            if src <= stop:
                return cursor + max(0.0, src - start)
            cursor += stop - start
        return cursor
    return at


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


def bass_roles(notes, ceiling):
    for n in notes:
        n.role = "bass" if n.midi <= ceiling else "inner"
    return notes


def fur_elise(root):
    seg = [(0, 11), (12, 33), (34.5, 156)]
    at = locate(seg)
    notes, total = splice(load(f"{root}/fur_Elise_WoO59.mid"), seg)
    right = [n for n in notes if n.track == 1]
    left = bass_roles([n for n in notes if n.track == 2], 50)
    top, comp, rest = skyline(right, reach=16)
    # The hands share one line here, so everything in the right hand stays with the player.
    melody = mark(top, "melody") + mark(comp, "companion") + mark(rest, "companion")
    c, back, storm, run, last = at(36), at(54.5), at(91.5), at(117), at(124.5)
    pedal = []
    for bar in grid(0.5, total, 1.5):
        inside = [n for n in left if bar - 0.01 <= n.beat < bar + 0.6]
        quick = [n for n in right if bar - 0.01 <= n.beat < bar + 1.49 and 0.06 < n.dur < 0.2]
        if run <= bar < run + 3.2 or (inside and len(quick) < 4):
            pedal += [(bar, True), (bar + 1.22, False)]
        else:
            pedal += [(bar, False)]
    return dict(
        notes=melody + left, melody=melody, total=total, pedal=sorted(pedal),
        bpm=74, shape=[(0, 0.9), (2, 1), (at(33), 1), (c, 1.03), (back - 3, 1.03), (back, 0.86), (back + 2.5, 1),
                       (storm - 1, 0.94), (storm + 1, 1.04), (run - 2, 1.0), (run, 0.96), (run + 5, 1.06), (last - 0.7, 0.8),
                       (last + 1.5, 0.96), (total - 8, 1), (total - 1.5, 0.74), (total, 0.62)],
        breath=0.035, phrase_len=6.0,
        dynamics=[(0, 46), (8, 50), (at(13), 58), (at(18), 60), (at(22), 46), (at(33), 52), (c, 70), (c + 9, 66), (c + 13, 74),
                  (back - 4, 70), (back, 46), (storm - 6, 52), (storm, 68), (storm + 8, 82), (storm + 13, 66), (storm + 20, 84),
                  (run - 2, 72), (run, 48), (run + 3, 70), (last, 44), (last + 8, 48), (total - 9, 54), (total, 34)],
        bar=1.5, offset=0.5, pulse=0.5, phrase=3.0, pickup=0.5,
        levels=dict(easy=dict(gap=0.74, stars=2, glide=False), normal=dict(gap=0.36, chord=4, stars=4),
                    hard=dict(gap=0.185, chord=2, chord_gap=0.36, stars=7)),
        preview=(0, 11), resolve=(45, 57, 64, 69, 76),
    )


def ode(root):
    source = load(f"{root}/ode.mid")
    first, half = splice(source, [(0, 64)])
    voices = []
    for verse in range(2):
        copy = [replace(n, beat=n.beat + verse * 64) for n in first]
        upper = [n for n in copy if n.track == 1]
        lower = [n for n in copy if n.track == 2]
        tops = {}
        for n in upper:
            if n.beat not in tops or n.midi > tops[n.beat].midi:
                tops[n.beat] = n
        soprano, alto, current = [], [], None
        for n in upper:
            sounding = current and current.beat + current.dur > n.beat + 0.05 and current.midi > n.midi
            if tops[n.beat] is n and not sounding:
                soprano.append(n)
                current = n
            else:
                alto.append(n)
        lows = {}
        for n in lower:
            if n.beat not in lows or n.midi < lows[n.beat].midi:
                lows[n.beat] = n
        for n in lower:
            n.role = "bass" if lows[n.beat] is n and n.midi <= 57 else "inner"
        mark(alto, "inner")
        mark(soprano, "melody")
        voices.append((soprano, alto, lower))
    melody = voices[0][0]
    others = voices[0][1] + voices[0][2] + voices[1][1] + voices[1][2]
    for n in voices[1][0]:
        melody.append(replace(n, midi=n.midi + 12, role="melody"))
        melody.append(replace(n, role="companion"))
    others += [replace(n, midi=n.midi - 12, role="bass") for n in voices[1][2] if n.role == "bass"]
    total = 128
    for n in melody + others:
        if n.beat + n.dur >= total - 0.1:
            n.dur = total + 1.5 - n.beat
    return dict(
        notes=melody + others, melody=melody, total=total, pedal=grid(0, total, 1),
        bpm=104, shape=[(0, 0.95), (3, 1), (45, 1), (47.6, 0.9), (49, 1), (61, 0.97), (64, 0.88), (66, 1), (109, 1.01),
                        (111.7, 0.88), (113, 1), (122, 0.96), (128, 0.74)],
        breath=0.02, phrase_len=16.0,
        dynamics=[(0, 56), (15, 60), (16, 54), (32, 64), (44, 72), (48, 66), (62, 56), (64, 74), (80, 78), (96, 74), (110, 90),
                  (112, 88), (124, 92), (128, 84)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0,
        levels=dict(easy=dict(gap=1.05, stars=1, glide=False), normal=dict(gap=0.52, chord=4, chord_gap=0.5, stars=3),
                    hard=dict(gap=0.26, chord=2, chord_gap=0.5, stars=5)),
        preview=(64, 80), resolve=(43, 55, 62, 67, 74),
    )


def rondo(root):
    notes, total = splice(load(f"{root}/KV331_3_RondoAllaTurca.mid"), [(0, 255)])
    right = [n for n in notes if n.track == 1]
    left = bass_roles([n for n in notes if n.track == 2], 57)
    top, comp, rest = skyline(right, reach=14)
    melody = mark(top, "melody") + mark(comp, "companion")
    mark(rest, "inner")
    # Light, detached touch for the march; the octave sections and the coda ring.
    for n in left:
        if 0.3 < n.dur <= 0.5:
            n.dur *= 0.62
    pedal = []
    for start, stop in ((49, 64), (113, 128), (177, 192), (193, 254)):
        for b in grid(start, stop, 2):
            pedal += [(b, True), (b + (0.95 if start < 190 else 1.8), False)]
    return dict(
        notes=melody + left + rest, melody=melody, total=total, pedal=sorted(pedal) or [0],
        bpm=122, shape=[(0, 0.96), (4, 1), (46, 0.99), (48, 0.94), (50, 1.02), (190, 1.0), (192, 0.97), (194, 1.03), (242, 1.03),
                        (249, 1.0), (252, 0.9), (255, 0.78)],
        breath=0.018, phrase_len=16.0,
        dynamics=[(0, 50), (15, 54), (16, 60), (23, 60), (24, 50), (32, 52), (37, 56), (39, 72), (40, 60), (45, 52), (48, 82), (55, 80),
                  (63, 80), (64, 54), (69, 56), (71, 66), (74, 56), (79, 58), (80, 80), (95, 74), (96, 56), (103, 66), (108, 58),
                  (112, 82), (127, 80), (128, 52), (143, 56), (145, 62), (160, 50), (165, 58), (167, 72), (169, 56), (176, 82),
                  (191, 86), (192, 84), (215, 82), (219, 62), (231, 70), (232, 86), (244, 88), (251, 96), (255, 98)],
        bar=2, offset=1, pulse=1, phrase=4, pickup=1,
        levels=dict(easy=dict(gap=0.92, stars=3, glide=False, hold=0.8), normal=dict(gap=0.42, chord=4, chord_gap=0.46, stars=5),
                    hard=dict(gap=0.225, chord=3, chord_gap=0.46, stars=9)),
        preview=(48, 64), resolve=(45, 57, 64, 69, 73, 76),
    )


def clair(root):
    seg = [(0, 117), (292.5, 324)]
    notes, total = splice(load(f"{root}/debussy_Ste_Bergamesq_Clair.mid"), seg)
    coda = 117
    upper = [n for n in notes if n.track == 1 and n.beat < coda]
    lower = [n for n in notes if n.track == 2 and n.beat < coda]
    top, comp, rest = skyline(upper, reach=12, overlap=0.3)
    melody = mark(top, "melody") + mark(comp, "companion")
    under = bass_roles(lower + rest, 49)
    for n in (n for n in notes if n.beat >= coda):
        final = n.beat >= total - 4.6
        if n.dur >= 1.4 and n.midi < 50:
            n.role = "bass"
            under.append(n)
        elif final:
            n.role = "melody" if n.midi >= 80 else "inner"
            (melody if n.midi >= 80 else under).append(n)
        else:
            n.role = "melody" if n.midi >= 60 or n.dur > 1 else "companion"
            melody.append(n)
    pedal = grid(0, 36, 4.5) + [21, 25.5, 30, 34.5] + grid(36, 81, 4.5) + [39, 43.5, 57] + grid(81, 117, 4.5) + [111, 115.5]
    for b in grid(coda, total, 1.5):
        if any(abs(n.beat - b) < 0.01 and n.midi <= 46 for n in under):
            pedal.append(b)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=sorted(set(pedal)),
        bpm=66, shape=[(0, 0.9), (4, 0.98), (33, 1), (36, 0.88), (38, 1), (60, 1), (63, 0.88), (65, 1.12), (81, 1.18), (99, 1.3), (106, 1.18),
                       (112, 0.98), (117, 0.8), (119, 1.0), (134, 0.96), (total - 6, 0.82), (total, 0.66)],
        breath=0.045, phrase_len=9.0,
        dynamics=[(0, 51), (10, 55), (20, 58), (32, 51), (36, 51), (46, 59), (56, 63), (62, 52), (64, 52), (72, 58), (81, 60), (98, 78),
                  (104, 76), (112, 60), (117, 47), (128, 50), (135, 51), (total, 42)],
        bar=4.5, offset=0, pulse=1.5, phrase=4.5, pickup=0,
        levels=dict(easy=dict(gap=0.95, stars=2, glide=False), normal=dict(gap=0.43, chord=3, chord_gap=0.6, stars=4),
                    hard=dict(gap=0.215, chord=2, chord_gap=0.42, stars=6)),
        preview=(0, 15), resolve=(37, 49, 56, 65, 68, 77),
    )


def moonlight(root):
    seg = [(0, 16), (164, 276)]
    notes, total = splice(load(f"{root}/moonlight-mids/moonlight1.mid"), seg)
    at = locate(seg)
    upper = [n for n in notes if n.track == 1]
    lower = [n for n in notes if n.track == 2]
    triplet = lambda n: abs(n.dur - 1 / 3) < 0.02 or abs(n.dur - 2 / 3) < 0.02
    voice = [n for n in upper if not triplet(n)]
    arps = [n for n in upper if triplet(n)] + [n for n in lower if triplet(n)]
    sung = [(n.beat, n.beat + n.dur) for n in voice]
    melody, under = mark(voice, "melody"), []
    for n in arps:
        covered = any(a - 0.02 <= n.beat < b - 0.02 for a, b in sung)
        beat = int(n.beat + 0.01)
        covered = covered or any(int(a + 0.01) == beat for a, _ in sung)
        if covered:
            n.role = "inner"
            under.append(n)
        else:
            n.role = "companion"
            melody.append(n)
    for n in lower:
        if not triplet(n):
            n.role = "bass"
            under.append(n)
    pedal = sorted({round(n.beat, 3) for n in lower if n.midi <= 44 and n.dur >= 0.99} | {0.0, 8.0})
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=pedal,
        bpm=57, shape=[(0, 0.94), (6, 1), (15, 0.97), (17, 1), (at(230), 1), (at(235.5), 0.88), (at(238), 1), (at(262), 0.98),
                       (at(268), 0.84), (total, 0.72)],
        breath=0.03, phrase_len=8.0,
        dynamics=[(0, 48), (12, 52), (18, 50), (at(176), 54), (at(192), 64), (at(200), 58), (at(206), 66), (at(218), 58), (at(230), 64),
                  (at(236), 52), (at(247), 58), (at(251), 48), (at(262), 46), (total, 34)],
        bar=4, offset=0, pulse=1, phrase=4, pickup=0, contour=0.25,
        levels=dict(easy=dict(gap=1.0, stars=1, glide=False, hold=0.9), normal=dict(gap=0.5, chord=4, stars=3),
                    hard=dict(gap=0.24, chord=3, stars=5)),
        preview=(14, 26), resolve=(37, 49, 56, 61, 64, 68),
    )


def canon(root):
    seg = [(0, 96), (224, 228)]
    notes, total = splice(load(f"{root}/Canon_per_3_Violini_e_Basso-mids/canon_per_3_violini_e_basso.mid"), seg)
    melody, under = [], []
    for n in notes:
        if n.beat >= 96:
            n.dur = 5
            (under if n.track == 4 else melody).append(n)
            n.role = {1: "companion", 2: "melody", 3: "companion", 4: "bass"}[n.track]
        elif n.track == 1 or (n.track == 4 and n.beat < 8):
            n.role = "melody"
            melody.append(n)
        elif n.track == 2 and n.beat >= 16 and n.beat % 4 < 0.01:
            # Where the canon lines meet on a downbeat, the second voice joins the player's hand.
            n.role = "companion"
            melody.append(n)
        else:
            n.role = "bass" if n.track == 4 else "inner"
            under.append(n)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=grid(0, 97, 1),
        bpm=63, shape=[(0, 0.95), (6, 1), (70, 1.01), (92, 1.0), (95, 0.88), (96, 0.76), (total, 0.7)],
        breath=0.02, phrase_len=8.0,
        dynamics=[(0, 48), (8, 54), (24, 60), (40, 66), (56, 68), (64, 62), (72, 72), (80, 78), (92, 82), (96, 70), (total, 60)],
        bar=4, offset=0, pulse=1, phrase=4, pickup=0,
        levels=dict(easy=dict(gap=0.93, stars=1, glide=False, hold=0.9), normal=dict(gap=0.46, chord=4, stars=4, hold=0.9),
                    hard=dict(gap=0.225, chord=2, stars=6, hold=0.9)),
        preview=(76, 88), resolve=(38, 50, 57, 62, 66, 69, 74),
    )


def entertainer(root):
    # Introduction, then the first, second, first and last strains; the trio in F is left out.
    seg = [(0, 8), (40, 72), (104, 168), (272, 304)]
    notes, total = splice(load(f"{root}/entertainer.mid"), seg)
    right = [n for n in notes if n.track == 1]
    left = bass_roles([n for n in notes if n.track == 2], 55)
    top, comp, rest = skyline(right, reach=14)
    melody = mark(top, "melody") + mark(comp, "companion")
    mark(rest, "inner")
    # Stride needs air: basses speak, chords stay short, and the pedal only colors the beat.
    for n in left:
        if 0.3 < n.dur <= 0.5:
            n.dur *= 0.7
    pedal = []
    for b in grid(8, total - 2, 1):
        pedal += [(b, True), (b + 0.42, False)]
    return dict(
        notes=melody + left + rest, melody=melody, total=total, pedal=sorted(pedal),
        bpm=80, shape=[(0, 0.94), (5, 0.98), (7.2, 0.84), (8.5, 1), (38, 1), (40, 0.97), (42, 1.01), (70, 1), (72, 0.96), (74, 1),
                       (102, 0.99), (104, 0.97), (106, 1.03), (130, 1.02), (133, 0.94), (total, 0.84)],
        breath=0.014, phrase_len=8.0,
        dynamics=[(0, 74), (6, 78), (8, 56), (12.5, 60), (13, 74), (16, 60), (22, 72), (24, 58), (30, 72), (39, 74), (40, 66), (56, 70), (66, 80),
                  (72, 58), (78, 76), (88, 60), (94, 76), (103, 80), (104, 72), (110, 80), (116, 88), (120, 74), (130, 88), (total, 94)],
        bar=2, offset=0, pulse=1, phrase=8, pickup=0.75, contour=0.25,
        levels=dict(easy=dict(gap=0.72, stars=2, glide=False, hold=0.8), normal=dict(gap=0.36, chord=3, chord_gap=0.5, stars=5),
                    hard=dict(gap=0.18, chord=2, chord_gap=0.36, stars=8)),
        preview=(7.25, 24), resolve=(36, 48, 55, 60, 64, 67, 72),
    )


def mountain_king(root):
    source = load(f"{root}/Dans_l_antre_du_roi_de_la_montagne.mid")
    # The typeset file lets grace notes push the last chords late; put those chords back on the beat.
    late = [n for n in source if n.track == 1 and n.beat >= 336]
    strikes = sorted({n.beat for n in late if n.dur > 0.2})
    for n in late:
        chord = next(b for b in strikes if b >= n.beat - 1e-6)
        n.beat += round(chord - 0.05) - chord
    notes, total = splice(source, [(0, 350)])
    right = [n for n in notes if n.track == 1]
    left = [n for n in notes if n.track == 2]
    top, comp, rest = skyline(right, reach=14)
    roll = [n for n in left if 342 <= n.beat < 348]
    melody = mark(top, "melody") + mark(comp, "companion") + mark(roll, "melody")
    mark(rest, "inner")
    under = bass_roles([n for n in left if not 342 <= n.beat < 348], 47)
    pedal = [(0, True), (3.6, False)]
    for b in grid(196, 340, 2):
        pedal += [(b, True), (b + 1.7, False)]
    pedal += [(342, True), (347.8, False), (349, True)]
    return dict(
        notes=melody + under + rest, melody=melody, total=total, pedal=sorted(pedal),
        bpm=138, shape=[(0, 0.88), (4, 0.88), (68, 0.91), (100, 0.95), (164, 1.0), (196, 1.05), (260, 1.12), (291, 1.16), (293, 1.08), (340, 1.1),
                        (347, 1.04), (total, 0.96)],
        breath=0.008, phrase_len=16.0,
        dynamics=[(0, 58), (4, 50), (66, 54), (68, 50), (98, 56), (100, 62), (130, 68), (162, 76), (180, 82), (196, 92), (258, 98), (290, 102),
                  (292, 104), (299, 88), (303, 92), (308, 104), (320, 94), (339, 108), (342, 62), (347, 96), (total, 112)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.15,
        levels=dict(easy=dict(gap=0.84, stars=2, glide=False, hold=0.8), normal=dict(gap=0.42, chord=3, chord_gap=0.42, stars=5, hold=0.6),
                    hard=dict(gap=0.205, chord=3, chord_gap=0.42, stars=9, hold=0.6)),
        preview=(196, 228), resolve=(35, 47, 54, 59, 62, 66, 71),
    )


def nocturne(root):
    seg = [(0, 23.5), (47.5, 95.5), (143.5, 222.5)]
    at = locate(seg)
    notes, total = splice(load(f"{root}/chopin_nocturne_op9_n2.mid"), seg)
    right = [n for n in notes if n.track == 1]
    left = bass_roles([n for n in notes if n.track == 2], 53)
    top, comp, rest = skyline(right, reach=12)
    melody = mark(top, "melody") + mark(comp, "companion")
    mark(rest, "inner")
    fall, home = at(193.5), at(210)
    return dict(
        notes=melody + left + rest, melody=melody, total=total,
        pedal=grid(0.5, at(186.5), 1.5) + [at(186.5), at(190.5), at(201)] + grid(at(210.5), total, 1.5),
        bpm=66, shape=[(0, 0.86), (1.5, 0.98), (22, 1), (24.5, 0.94), (27, 1.03), (43, 1), (47, 0.84), (50, 1), (68, 1), (71, 0.88), (73, 0.98),
                       (at(168), 1.04), (at(180), 1.1), (at(185), 0.96), (at(187), 0.82), (at(192.5), 0.9), (fall, 0.95), (at(198), 1.26),
                       (at(206), 1.3), (at(209.4), 0.92), (home, 0.86), (at(216), 0.86), (total, 0.62)],
        breath=0.05, phrase_len=6.0,
        dynamics=[(0, 58), (6, 62), (12, 58), (14, 68), (18, 58), (24, 62), (34, 58), (36, 72), (44, 64), (48, 60), (60, 60), (62, 74), (70, 54),
                  (72, 56), (at(156), 60), (at(170), 72), (at(178), 84), (at(186.5), 92), (at(192), 78), (fall, 56), (at(200), 66), (at(208), 46),
                  (home, 48), (total, 36)],
        bar=6, offset=0.5, pulse=1.5, phrase=6, pickup=0.5,
        levels=dict(easy=dict(gap=0.95, stars=2, glide=False), normal=dict(gap=0.44, chord=3, chord_gap=0.6, stars=4),
                    hard=dict(gap=0.215, chord=2, chord_gap=0.42, stars=7)),
        preview=(0, 12.4), resolve=(39, 51, 58, 63, 67, 70, 75),
    )


CLASSICS = [
    dict(id="fur-elise", make=fur_elise, title="Für Elise", work="Bagatelle in A minor, WoO 59", composer="Ludwig van Beethoven",
         short="Beethoven", year=1810, key="A minor", meter="3/8", extent="complete, without repeats",
         palette=["#B8D4F5", "#C8B8EF"], motif="orbit",
         source=dict(title="Für Elise", url="https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=931", ref="Mutopia-2015/08/18-931",
                     editor="Stelios Samelis", edition="Breitkopf & Härtel, 1888", license="Public Domain")),
    dict(id="clair-de-lune", make=clair, title="Clair de lune", work="Suite bergamasque, L. 75", composer="Claude Debussy",
         short="Debussy", year=1905, key="D♭ major", meter="9/8", extent="excerpt: bars 1–26 and 66–72",
         palette=["#D6E6FA", "#9FBDEB"], motif="moon",
         source=dict(title="Suite Bergamasque: Clair de Lune", url="https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1778",
                     ref="Mutopia-2010/12/21-1778", editor="Keith OHara", edition="E. Fromont, 1905", license="Public Domain")),
    dict(id="ode-to-joy", make=ode, title="Ode to Joy", work="Hymn from Symphony No. 9, Op. 125", composer="Ludwig van Beethoven",
         short="Beethoven", year=1824, key="G major", meter="4/4", extent="complete hymn, two verses",
         palette=["#B4DACC", "#D9E8C8"], motif="rays",
         source=dict(title="Ode to Joy", url="https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=528", ref="Mutopia-2009/08/05-528",
                     editor="Peter Chubb", edition="Various", license="Public Domain")),
    dict(id="canon-in-d", make=canon, title="Canon in D", work="Canon for three violins and bass", composer="Johann Pachelbel",
         short="Pachelbel", year=1694, key="D major", meter="4/4", extent="excerpt: bars 1–24 and the final bar",
         palette=["#BFE0DA", "#B8D4F5"], motif="weave",
         source=dict(title="Canon per 3 Violini e Basso", url="https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2047",
                     ref="Mutopia-2015/09/02-2047", editor="Michael Fischer v. Mollard", edition="IMSLP", license="CC BY 4.0",
                     licenseUrl="https://creativecommons.org/licenses/by/4.0/")),
    dict(id="moonlight", make=moonlight, title="Moonlight Sonata", work="Sonata No. 14, Op. 27 No. 2, first movement",
         composer="Ludwig van Beethoven", short="Beethoven", year=1802, key="C♯ minor", meter="2/2",
         extent="excerpt: bars 1–4 and 42–69", palette=["#A9B9E8", "#9D91D3"], motif="tide",
         source=dict(title="Sonata No. 14 “Moonlight”", url="https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=276",
                     ref="Mutopia-2007/02/11-276", editor="Stewart Holmes", edition="Berners, 1908, ed. A. Winterberger",
                     license="CC BY-SA 2.5", licenseUrl="https://creativecommons.org/licenses/by-sa/2.5/")),
    dict(id="turkish-march", make=rondo, title="Rondo alla Turca", work="Sonata No. 11, K. 331, third movement",
         composer="Wolfgang Amadeus Mozart", short="Mozart", year=1784, key="A minor", meter="2/4", extent="complete, without repeats",
         palette=["#D9C2EE", "#EBC9D6"], motif="steps",
         source=dict(title="Sonate Opus KV 331 - Rondo Alla Turca", url="https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=108",
                     ref="Mutopia-2015/08/13-108", editor="Rune Zedeler and Chris Sawer", edition="IMSLP", license="Public Domain")),
    dict(id="mountain-king", make=mountain_king, title="Mountain King", work="In the Hall of the Mountain King, Op. 46 No. 4",
         composer="Edvard Grieg", short="Grieg", year=1874, key="B minor", meter="4/4", extent="complete, in Grieg’s own piano version",
         palette=["#A9D6BD", "#A3AEE6"], motif="steps",
         source=dict(title="In the Hall of the Mountain King", url="https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1888",
                     ref="Mutopia-2013/12/07-1888", editor="Coyau", edition="The University Society, 1918", license="Public Domain")),
    dict(id="entertainer", make=entertainer, title="The Entertainer", work="A ragtime two step", composer="Scott Joplin",
         short="Joplin", year=1902, key="C major", meter="2/4", extent="without repeats or the trio",
         palette=["#F1D6AE", "#EDBBAF"], motif="steps",
         source=dict(title="The Entertainer", url="https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=263", ref="Mutopia-2016/11/25-263",
                     editor="Chris Sawer", edition="Reproduction of the original edition, 1902", license="Public Domain")),
    dict(id="nocturne", make=nocturne, title="Nocturne in E♭", work="Nocturne, Op. 9 No. 2", composer="Frédéric Chopin",
         short="Chopin", year=1832, key="E♭ major", meter="12/8", extent="excerpt: bars 1–4, 9–16 and 25–34",
         palette=["#CDBFF2", "#F0C6D9"], motif="moon",
         source=dict(title="Nocturne, Op. 9 No. 2", url="https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1590",
                     ref="Mutopia-2014/12/18-1590", editor="Renato Biolcati Rinaldi", edition="G. Schirmer, 1881",
                     license="CC BY-SA 3.0", licenseUrl="https://creativecommons.org/licenses/by-sa/3.0/")),
]

PIECES = [dict(p, shelf="popular") for p in SONGS + classics.TRADITIONAL] + [dict(p, shelf="classics") for p in CLASSICS + classics.PIECES]
