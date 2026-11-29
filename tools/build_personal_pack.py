#!/usr/bin/env python3
"""Construit le PAQUET PERSONNEL (annales + corrigés reviser-dec) au format DéontoDEC.

Ce paquet contient des extraits de corrigés « usage strictement personnel » :
il ne doit JAMAIS être publié (dépôt public, site, partage). Il s'importe dans
l'application par « Base > Importer un paquet » et reste dans l'espace privé du compte.

Usage :
  python3 tools/build_personal_pack.py --corriges DIR_CORRIGES_TXT --sujets DIR_SUJETS_TXT \
      --themes qs_tagged.json --out paquet-personnel.json

Entrées : textes extraits des PDF (pdfplumber, filigrane retiré), un fichier par PDF.
"""
import argparse, json, re, glob, os, unicodedata, datetime

MOIS = {"mai": "M", "novembre": "N"}
QCM_SESSIONS = {"2018N", "2019N", "2020N", "2023M", "2025N", "2026N"}
FOOTER = re.compile(r"^(--- page \d+ ---|Diplôme d.expertise comptable.*Page \d+|.*Page \d+ sur \d+|reviser-dec\s*\.?fr.*|La plateforme ultime.*|\d+/\d+)$", re.I)

def norm(s):
    s = unicodedata.normalize("NFKD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.findall(r"[a-z0-9]{4,}", s)

def sess_key(mois, annee):
    return f"{annee}{MOIS[mois.lower()]}"

def clean_lines(t):
    out = []
    for l in t.splitlines():
        l = l.rstrip()
        if FOOTER.match(l.strip()):
            continue
        out.append(l)
    return out

def parse_corrige(path):
    t = open(path, encoding="utf-8").read()
    m = re.search(r"Session (Mai|Novembre) (20\d\d)", t)
    key = sess_key(m.group(1), m.group(2))
    lines = clean_lines(t)
    text = "\n".join(lines)
    parts = re.split(r"\nQuestion (\d+)\n", text)
    items, seen = [], {}
    for i in range(1, len(parts), 2):
        n = int(parts[i]); body = parts[i + 1]
        seen[n] = seen.get(n, 0) + 1
        suffix = "" if seen[n] == 1 else "b"
        src = ""
        if "TEXTES SOURCES" in body:
            body, src = body.split("TEXTES SOURCES", 1)
        mm = re.search(r"Réponse (exacte|attendue)\s*:\s*", body)
        if not mm:
            continue
        head, rest = body[:mm.start()], body[mm.end():]
        opts = []
        om = re.findall(r"\(cid:127\)\s*([a-e])\)\s*(.*?)(?=\(cid:127\)|$)", head.replace("\n", " "), re.S)
        if om:
            opts = [(a.upper(), re.sub(r"\s+", " ", b).strip()) for a, b in om]
            head = head.split("(cid:127)")[0]
        enonce = re.sub(r"\s+", " ", head).strip()
        # réponse = jusqu'à la première ligne terminée par un point ; le reste = explication
        rl = rest.split("\n"); ans = []
        for j, l in enumerate(rl):
            ans.append(l.strip())
            if l.strip().endswith((".", ".»", "»")) and len(" ".join(ans)) > 15:
                break
            nxt = rl[j + 1].strip() if j + 1 < len(rl) else ""
            if nxt[:1].isupper() and not l.strip().endswith((",", ";", ":", "(", "-", "–", "d'", "l'")) and len(" ".join(ans)) > 15 \
                    and not re.match(r"^(UE|EEE|CNCC|CRCC|H2A|H3C|OEC|AMF|NEP|NP|SA|SAS|SARL|SEL|CGI|L\.|R\.|D\.)\b", nxt):
                break
        reponse = re.sub(r"\s+", " ", " ".join(ans)).strip()
        expl = re.sub(r"\s+", " ", " ".join(x.strip() for x in rl[j + 1:])).strip()
        refs = [re.sub(r"\s+", " ", r).strip() for r in src.split("›") if r.strip()]
        items.append(dict(session=key, n=n, suffix=suffix, enonce=enonce, options=opts,
                          reponse=reponse, explication=expl, refs=refs))
    return key, items

def parse_sujet(path):
    t = open(path, encoding="utf-8").read()
    m = re.search(r"[Ss]ession (?:de )?(mai|novembre) (20\d\d)", t, re.I)
    if not m:
        return None, []
    key = sess_key(m.group(1), m.group(2))
    lines = clean_lines(t)
    qs, cur, opt = [], None, None
    qre = re.compile(r"^\s*(\d{1,2})\s*[\.\)]\s+(\S.*)$")
    ore = re.compile(r"^\s*([A-Ea-e])\s*[\.\)]\s+(\S.*)$")
    for l in lines:
        q = qre.match(l); o = ore.match(l)
        if q and (cur is None or int(q.group(1)) == cur["n"] + 1):
            cur = dict(n=int(q.group(1)), enonce=q.group(2), options=[]); qs.append(cur); opt = None
        elif o and cur is not None:
            opt = [o.group(1).upper(), o.group(2)]; cur["options"].append(opt)
        elif cur is not None and l.strip():
            if opt is not None:
                opt[1] += " " + l.strip()
            else:
                cur["enonce"] += " " + l.strip()
    for q in qs:
        q["enonce"] = re.sub(r"\s+", " ", q["enonce"]).strip()
        q["options"] = [(a, re.sub(r"\s*DEC (MAI|NOVEMBRE) \d{4}.*$", "", re.sub(r"\s+", " ", b), flags=re.I).strip(" ;.")) for a, b in q["options"]]
    return key, qs

def match_answer(reponse, expl, options):
    """Retrouve la lettre correcte d'un QCM officiel à partir du corrigé.
    Règle stricte (tolérance zéro) : la réponse attendue du corrigé doit reprendre
    au moins 85 % des mots de l'option, et une seule option doit atteindre ce seuil.
    Sinon, pas de clé : la question reste en format « réponse rédigée »."""
    ra = set(norm(reponse))
    hits = []
    for a, txt in options:
        to = set(norm(txt))
        if to and len(ra & to) / len(to) >= 0.85:
            hits.append(a)
    if len(hits) == 1:
        return hits[0], "haute"
    return None, "aucune"

def grille_from(reponse):
    parts = re.split(r"\s*;\s*|\s*\(\d\)\s*|\s+et\s+(?=[a-zé])|,\s+(?=(?:le|la|les|l'|un|une|des|ou|d'|aux?)\b)", reponse)
    parts = [p.strip(" .:") for p in parts if len(p.strip()) > 3]
    return parts[:6] if 1 < len(parts) <= 8 else [reponse.strip(" .")]

def programme_chapters(verif):
    prog = json.load(open(os.path.join(verif, "programme-officiel.json"), encoding="utf-8"))
    out = []
    for t in prog["themes"]:
        for st in t["sous_themes"]:
            out.append(dict(id=st["id"], titre=st["titre"], partie=st["partie"], ordre=st["ordre"], theme_id=t["id"], theme=t["titre"]))
    return out


def apply_verification(verif, items, sessions, report):
    """Rattache chaque question à la rubrique du programme officiel et ajoute la couche de vérification.
    La réponse historique (corrigé) n'est jamais modifiée : la correction actualisée est une couche séparée."""
    chapitres = programme_chapters(verif)
    known = {c["id"] for c in chapitres}
    corr = json.load(open(os.path.join(verif, "corrections-annales.json"), encoding="utf-8"))["questions"]
    by_id = {it["id"]: it for it in items}
    sess = {s["id"]: s for s in sessions}
    # Questions présentes au registre mais absentes du découpage du sujet (sujets sans corrigé)
    for qid, v in corr.items():
        if qid in by_id:
            continue
        m = re.match(r"Q-(\d{4})([MN])-(\d+)", qid)
        sid = f"S-{m.group(1)}{m.group(2)}"
        if sid not in sess or v.get("correction_historique"):
            continue
        it = dict(id=qid, chapitre_id=None, partie=v["partie"], type="qrc", enonce=v["enonce"], options=[], reponse=None, grille=[],
                  explication=None, refs=[], difficulte=2, origine="annale", correction_source=None,
                  session=dict(id=sid, label=sess[sid]["label"], n=int(m.group(3)), format=sess[sid]["format"]),
                  statut="sans_corrige", date_verification=None)
        items.append(it); by_id[qid] = it; sess[sid]["items"].append(qid); report["sans_corrige"] += 1
    corrections = []
    for it in items:
        v = corr.get(it["id"])
        if not v:
            continue
        it["theme"] = it.pop("theme", None) or None
        if v.get("programme_id") in known:
            it["chapitre_id"] = v["programme_id"]
        if v.get("regles"):
            it["regles"] = v["regles"]
        if it["statut"] == "sans_corrige":
            continue
        corrections.append(dict(id=it["id"], correction_actualisee=v.get("correction_actualisee") or None,
                                justification=v.get("justification") or None, regles=v.get("regles") or [],
                                statut=v["statut"], date_verification=v.get("date_verification")))
    for s in sessions:
        s["items"].sort(key=lambda i: (int(re.match(r"Q-\d{4}[MN]-(\d+)", i).group(1)), i))
    report["statuts"] = dict(__import__("collections").Counter(c["statut"] for c in corrections))
    return chapitres, corrections


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--corriges", required=True)
    ap.add_argument("--sujets", required=True)
    ap.add_argument("--themes", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--verif", help="dossier contenu/ du registre de vérification (programme-officiel.json, corrections-annales.json)")
    a = ap.parse_args()

    themes = {}
    for x in json.load(open(a.themes, encoding="utf-8")):
        mo, an = x["session"].split()
        themes.setdefault((sess_key(mo, an), x["n"]), x["theme"])

    corr = {}
    for f in sorted(glob.glob(os.path.join(a.corriges, "*.txt"))):
        k, its = parse_corrige(f)
        corr.setdefault(k, its)
    sujets = {}
    for f in sorted(glob.glob(os.path.join(a.sujets, "*.txt"))):
        k, qs = parse_sujet(f)
        if k and k not in sujets and len(qs) >= 15:
            sujets[k] = qs

    chap_ids = {}
    def chap(part, theme):
        cid = "C-" + part + "-" + re.sub(r"[^A-Z0-9]+", "-", "".join(c for c in unicodedata.normalize("NFKD", theme.upper()) if not unicodedata.combining(c))).strip("-")[:28]
        chap_ids.setdefault(cid, dict(id=cid, partie=part, titre=theme))
        return cid

    items, sessions, report = [], [], dict(qcm_ok=0, qcm_moyenne=0, qcm_sans_cle=0, cartes=0, sans_corrige=0)
    allkeys = sorted(set(corr) | set(sujets), key=lambda k: (k[:4], k[4]))
    for k in allkeys:
        an, mo = k[:4], k[4]
        fmt = "QCM" if k in QCM_SESSIONS else "QRC"
        label = ("Mai " if mo == "M" else "Novembre ") + an
        ids = []
        sub = {q["n"]: q for q in sujets.get(k, [])}
        src_items = corr.get(k)
        if src_items is None:  # sujet sans corrigé
            for q in sujets[k]:
                part = "EC" if q["n"] <= 10 else "CAC"
                iid = f"Q-{k}-{q['n']}"
                it = dict(id=iid, chapitre_id=chap(part, themes.get((k, q["n"]), "Divers " + part)), partie=part,
                          type="qcm" if (fmt == "QCM" and len(q["options"]) >= 3) else "qrc", enonce=q["enonce"],
                          options=[dict(lettre=l, texte=t, correct=None) for l, t in q["options"]] if fmt == "QCM" else [],
                          reponse=None, grille=[], explication=None, refs=[], difficulte=2,
                          origine="annale", correction_source=None, session=dict(id="S-" + k, label=label, n=q["n"], format=fmt),
                          statut="sans_corrige", date_verification=None)
                items.append(it); ids.append(iid); report["sans_corrige"] += 1
        else:
            for q in src_items:
                part = "EC" if q["n"] <= 10 else "CAC"
                iid = f"Q-{k}-{q['n']}{q['suffix']}"
                options, typ, conf = [], "qrc", None
                if q["options"]:
                    letter_m = re.match(r"([a-e])\)", q["reponse"])
                    good = letter_m.group(1).upper() if letter_m else None
                    options = [dict(lettre=l, texte=t, correct=(l == good)) for l, t in q["options"]]
                    typ, conf = ("qcm", "haute") if good else ("qrc", None)
                elif fmt == "QCM" and q["n"] in sub and len(sub[q["n"]]["options"]) >= 3 and not q["suffix"]:
                    so = sub[q["n"]]["options"]
                    good, conf = match_answer(q["reponse"], q["explication"], so)
                    if good:
                        options = [dict(lettre=l, texte=t, correct=(l == good)) for l, t in so]
                        typ = "qcm"
                        q["reponse"] = dict(so)[good]
                if typ == "qcm":
                    report["qcm_ok" if conf == "haute" else "qcm_moyenne"] += 1
                elif fmt == "QCM":
                    report["qcm_sans_cle"] += 1
                else:
                    report["cartes"] += 1
                enonce = q["enonce"] or (sub.get(q["n"], {}).get("enonce", ""))
                it = dict(id=iid, chapitre_id=chap(part, themes.get((k, q["n"]), "Divers " + part)), theme=themes.get((k, q["n"])), partie=part,
                          type=typ, enonce=enonce, options=options,
                          reponse=re.sub(r"^[a-e]\)\s*", "", q["reponse"]), grille=grille_from(re.sub(r"^[a-e]\)\s*", "", q["reponse"])),
                          explication=q["explication"], refs=[dict(texte=r) for r in q["refs"]], difficulte=2,
                          origine="annale" if typ == "qcm" or fmt == "QRC" else "reformulee",
                          correction_source="autre", source_correction="Corrigé reviser-dec.fr (non officiel, usage personnel)",
                          cle_qcm=conf, session=dict(id="S-" + k, label=label, n=q["n"], format=fmt),
                          statut="a_verifier", date_verification=None, historique=None, actualisee=None)
                items.append(it); ids.append(iid)
        sessions.append(dict(id="S-" + k, label=label, annee=int(an), mois=mo, format=fmt, items=ids,
                             corrige=k in corr, sujet_officiel=k in sujets))
    corrections, chapitres = [], sorted(chap_ids.values(), key=lambda c: (c["partie"], c["titre"]))
    if a.verif:
        chapitres, corrections = apply_verification(a.verif, items, sessions, report)
    pack = dict(
        pack=dict(id="personnel-annales", titre="Annales DEC épreuve 1 et corrigés reviser-dec", version=datetime.date.today().isoformat().replace("-", "."),
                  licence="personnel", avertissement="Corrigés reviser-dec.fr : reproduction et diffusion interdites, usage strictement personnel. Ne jamais publier ce fichier.",
                  genere_le=datetime.datetime.now().isoformat(timespec="seconds")),
        chapitres=chapitres, notions=[], items=items, sessions=sessions, regles=[], corrections=corrections)
    json.dump(pack, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(dict(items=len(items), sessions=len(sessions), chapitres=len(chap_ids), **report), ensure_ascii=False))

if __name__ == "__main__":
    main()
