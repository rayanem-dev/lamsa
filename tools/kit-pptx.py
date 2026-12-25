"""Présentation PowerPoint FR / EN / AR (arabe de droite à gauche), à partir des textes et captures du kit."""
import json, sys
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt

donnees, kit, logo = sys.argv[1:4]
d = json.load(open(donnees, encoding='utf-8'))
NUIT, OR = RGBColor(0x1F, 0x2A, 0x3B), RGBColor(0x8A, 0x61, 0x31)

for langue, t in d['textes'].items():
    rtl = langue == 'ar'
    p = Presentation()
    p.slide_width, p.slide_height = Inches(13.333), Inches(7.5)

    def texte(diapo, x, y, w, h, lignes, taille=20, couleur=NUIT, gras=False):
        x = 13.333 - x - w if rtl else x
        cadre = diapo.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)).text_frame
        cadre.word_wrap = True
        for i, ligne in enumerate(lignes):
            par = cadre.paragraphs[0] if i == 0 else cadre.add_paragraph()
            par.alignment = PP_ALIGN.RIGHT if rtl else PP_ALIGN.LEFT
            if rtl:
                par._p.get_or_add_pPr().set('rtl', '1')
            run = par.add_run()
            run.text = ligne
            run.font.size, run.font.bold, run.font.color.rgb = Pt(taille), gras, couleur
            par.space_after = Pt(10)

    def diapo(titre=None):
        s = p.slides.add_slide(p.slide_layouts[6])
        if titre:
            texte(s, 0.7, 0.5, 12, 1, [titre], 32, NUIT, True)
        return s

    def image(s, chemin, x, y, hauteur):
        img = s.shapes.add_picture(chemin, Inches(x), Inches(y), height=Inches(hauteur))
        if rtl:
            img.left = p.slide_width - img.left - img.width

    s = diapo()
    image(s, logo, 0.8, 1.8, 3)
    texte(s, 4.5, 2.3, 8, 1, [t['titre']], 44, NUIT, True)
    texte(s, 4.5, 3.5, 8, 1, [t['accroche']], 24, OR)
    s = diapo(t['pourquoi'])
    texte(s, 0.7, 1.8, 12, 5, ['• ' + x for x in t['points']], 22)
    for i, v in enumerate(d['pages']):
        s = diapo(t['pages'][v])
        image(s, f'{kit}/captures/{langue}-{v}.jpg', 4.9, 1.5, 5.7)
    s = diapo(t['essai'])
    texte(s, 0.7, 2.2, 12, 3, [d['url'], d['contact']], 28, OR)
    p.save(f'{kit}/presentation-{langue}.pptx')
