#!/usr/bin/env python3
"""Construit le paquet PARTAGEABLE (content/officiel.json) à partir des fichiers du registre de vérification
(dossier contenu/ : programme-officiel.json, registre-verification.json, notions-nouvelles.json, couverture.json).

Ce paquet ne contient que du contenu rédigé à partir des textes officiels : programme, règles vérifiées,
notions et questions nouvelles. Il n'inclut JAMAIS corrections-annales.json (qui contient les corrigés reviser-dec).

Usage : python3 tools/build_content.py --verif chemin/vers/contenu --out content/officiel.json
"""
import argparse, datetime, json, os, sys

STATUTS = {"valide", "corrige", "conteste", "a_verifier", "obsolete"}


def load(d, f):
    with open(os.path.join(d, f), encoding="utf-8") as fh:
        return json.load(fh)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--verif", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    prog = load(a.verif, "programme-officiel.json")
    reg = load(a.verif, "registre-verification.json")
    nn = load(a.verif, "notions-nouvelles.json")
    cov = load(a.verif, "couverture.json") if os.path.exists(os.path.join(a.verif, "couverture.json")) else {"couverture": []}
    covmap = {c["programme_id"]: c for c in cov.get("couverture", [])}

    chapitres, programme = [], []
    for t in prog["themes"]:
        programme.append(dict(id=t["id"], titre=t["titre"], sous_themes=[s["id"] for s in t["sous_themes"]]))
        for s in t["sous_themes"]:
            c = covmap.get(s["id"], {})
            chapitres.append(dict(id=s["id"], titre=s["titre"], partie=s["partie"], ordre=s["ordre"], theme_id=t["id"], theme=t["titre"],
                                  annales=dict(total=c.get("annales_total", 0), EC=c.get("annales_EC", 0), CAC=c.get("annales_CAC", 0),
                                               niveau=c.get("niveau_annales"))))
    chap_ids = {c["id"] for c in chapitres}

    regles = []
    for r in reg["regles"]:
        regles.append({k: r.get(k) for k in ("id", "partie", "programme_id", "texte", "ref_actuelle", "ref_ancienne", "source_type",
                                             "source_titre", "source_url", "version_texte", "date_lecture", "statut", "note")})
    rmap = {r["id"]: r for r in regles}

    errors, notions, items = [], [], []
    for n in nn["notions"]:
        if n["programme_id"] not in chap_ids:
            errors.append(f"{n['id']} : rubrique inconnue {n['programme_id']}")
        for rid in n.get("regles", []):
            if rid not in rmap:
                errors.append(f"{n['id']} : règle inconnue {rid}")
        notions.append(dict(id=n["id"], chapitre_id=n["programme_id"], partie=n["partie"], titre=n["titre"], essentiel=n.get("essentiel"),
                            approfondissement=n.get("approfondissement"), regle=n.get("regle"), exceptions=n.get("exceptions") or [],
                            pieges=n.get("pieges") or [], exemple=n.get("exemple"), regles=n.get("regles") or [],
                            statut=n.get("statut"), date_verification=n.get("date_verification"),
                            questions=[q["id"] for q in n.get("questions", [])]))
        for q in n.get("questions", []):
            if q.get("statut") not in STATUTS:
                errors.append(f"{q['id']} : statut inconnu {q.get('statut')}")
            if q["type"] in ("qcm", "qcm_multi", "vf") and not any(o.get("correct") for o in q.get("options", [])):
                errors.append(f"{q['id']} : aucune bonne réponse")
            refs = []
            for rid in q.get("regles", []):
                r = rmap.get(rid)
                if r and r.get("ref_actuelle"):
                    refs.append(dict(texte=r["ref_actuelle"], url=r.get("source_url") or None))
            items.append(dict(id=q["id"], notion_id=n["id"], chapitre_id=n["programme_id"], partie=n["partie"], type=q["type"],
                              enonce=q["enonce"], options=q.get("options") or [], reponse=q.get("reponse"), grille=q.get("grille") or [],
                              explication=q.get("explication"), pourquoi_faux=q.get("pourquoi_faux") or {}, refs=refs,
                              regles=q.get("regles") or [], difficulte=q.get("difficulte", 2), origine=q.get("origine", "nouvelle"),
                              correction_source="pedagogique",
                              source_correction="Rédigée à partir des textes officiels du registre de vérification",
                              statut=q.get("statut"), date_verification=n.get("date_verification")))
    if errors:
        print("\n".join(errors), file=sys.stderr)
        sys.exit(1)

    pack = dict(
        pack=dict(id="officiel-programme", titre="Programme officiel, règles vérifiées et questions nouvelles",
                  version=datetime.date.today().isoformat().replace("-", "."), licence="partageable",
                  source=prog.get("source"), date_verification=nn.get("date_verification"),
                  avertissement="Contenu rédigé à partir des textes officiels. Les éléments au statut « à vérifier » ou « contesté » "
                                "n'entrent pas dans le parcours validé."),
        programme=programme, chapitres=chapitres, notions=notions, items=items, sessions=[], regles=regles)
    with open(a.out, "w", encoding="utf-8") as fh:
        json.dump(pack, fh, ensure_ascii=False, indent=1)
    from collections import Counter
    print(json.dumps(dict(chapitres=len(chapitres), notions=len(notions), items=len(items), regles=len(regles),
                          statuts_items=Counter(i["statut"] for i in items), types=Counter(i["type"] for i in items)), ensure_ascii=False))


if __name__ == "__main__":
    main()
