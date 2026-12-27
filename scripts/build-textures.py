"""Erzeugt die Rasterebenen fuer ORBIS (equirektangulaer, 4096x2048, WebP).

Eingaben (Ordner als 1. Argument):
  ne_10m_admin_0_countries_deu.geojson, ne_50m_lakes.geojson  (Natural Earth 5.1.2, gemeinfrei)
  earth-topology.png  (Hoehenrelief, NASA-Daten, ueber das three-globe-Repo)
  earth-blue-marble.jpg (NASA Blue Marble, gemeinfrei)
  earth-night.jpg       (NASA Black Marble / Earth at Night, gemeinfrei)
Ausgabe: src/data/tex/*.webp

Aufruf: python3 scripts/build-textures.py ../dl
"""
import json, sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

SRC = sys.argv[1] if len(sys.argv) > 1 else '../dl'
OUT = 'src/data/tex'
W, H = 4096, 2048
os.makedirs(OUT, exist_ok=True)


def to_px(lon, lat):
    return ((lon + 180) / 360 * W, (90 - lat) / 180 * H)


def rasterize(path, fill=255, filt=None):
    img = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(img)
    for f in json.load(open(path))['features']:
        if filt and not filt(f['properties']):
            continue
        g = f['geometry']
        polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
        for poly in polys:
            for i, ring in enumerate(poly):
                d.polygon([to_px(x, y) for x, y in ring], fill=fill if i == 0 else 0)
    return np.array(img) > 127


land = rasterize(os.path.join(SRC, 'ne_10m_admin_0_countries_deu.geojson'))
lakes = rasterize(os.path.join(SRC, 'ne_50m_lakes.geojson'), filt=lambda p: (p.get('scalerank') or 9) <= 3)
land &= ~lakes

# Hoehe (0..1) auf 4096 hochskalieren und glaetten
topo = Image.open(os.path.join(SRC, 'earth-topology.png')).convert('L').resize((W, H), Image.BICUBIC)
elev = np.asarray(topo, dtype=np.float32) / 255.0
elev = ndimage.gaussian_filter(elev, 1.2)
elev = np.where(land, elev, 0)

# Hypsometrische Farbskala (Tiefland gruen -> Huegel gelb -> Gebirge braun -> Hochgebirge hell)
stops = np.array([0.0, 0.04, 0.12, 0.25, 0.42, 0.62, 1.0])
cols = np.array([
    [104, 150, 92], [150, 180, 110], [205, 196, 138], [196, 160, 110],
    [160, 120, 90], [190, 175, 165], [245, 245, 245]], dtype=np.float32)
e = np.clip(elev, 0, 1)
rgb = np.stack([np.interp(e, stops, cols[:, c]) for c in range(3)], axis=-1)

# Schummerung (Hillshade) aus Nordwest
dy, dx = np.gradient(elev * 40.0)
az, alt = np.radians(315), np.radians(40)
slope = np.arctan(np.hypot(dx, dy))
aspect = np.arctan2(-dx, dy)
shade = np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect)
shade = np.clip(shade, 0, 1)
shade = 0.55 + 0.6 * (shade - shade[land].mean() if land.any() else 0)
rgb = np.where(land[..., None], rgb * np.clip(shade, 0.6, 1.25)[..., None], 0)

# Eis: Antarktis und Groenland-Inlandeis weiss, mit leichter Schummerung
lat = 90 - (np.arange(H) + 0.5) / H * 180
LAT = np.repeat(lat[:, None], W, axis=1)
grl = rasterize(os.path.join(SRC, 'ne_10m_admin_0_countries_deu.geojson'), filt=lambda p: p['ADM0_A3'] == 'GRL')
ice = land & ((LAT < -60) | (grl & (elev > 0.035)))
ice = ndimage.gaussian_filter(ice.astype(np.float32), 1.5)
icecol = np.array([236, 241, 247], np.float32)[None, None, :] * np.clip(0.8 + 0.25 * shade, 0.75, 1.08)[..., None]
rgb = rgb * (1 - ice[..., None]) + icecol * ice[..., None]

# Meer: Schelf hell, Tiefsee dunkel – angenaehert ueber Abstand zur Kueste
lab, n = ndimage.label(land)
sizes = ndimage.sum(land, lab, range(1, n + 1))
big = np.isin(lab, np.nonzero(sizes > 400)[0] + 1)
dist = ndimage.distance_transform_edt(~big)
depth = np.clip(dist / 28.0, 0, 1) ** 0.7
shallow, deep = np.array([128, 182, 214], np.float32), np.array([40, 92, 148], np.float32)
sea = shallow * (1 - depth[..., None]) + deep * depth[..., None]
lakecol = np.array([120, 175, 210], np.float32)
sea = np.where(lakes[..., None], lakecol, sea)
rgb = np.where(land[..., None], rgb, sea)

Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(os.path.join(OUT, 'physisch.webp'), quality=82, method=6)

# Satellit und Nacht: nur Format/Groesse
for src, name in [('earth-blue-marble.jpg', 'satellit'), ('earth-night.jpg', 'nacht')]:
    Image.open(os.path.join(SRC, src)).convert('RGB').resize((W, H), Image.LANCZOS).save(os.path.join(OUT, name + '.webp'), quality=80, method=6)

for f in sorted(os.listdir(OUT)):
    print(f, os.path.getsize(os.path.join(OUT, f)))

# Wassermaske fuer Welleneffekt (weiss = Wasser), 2048x1024, leicht weichgezeichnet
water = Image.fromarray(((~land) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5))
water.save(os.path.join(OUT, 'wasser.png'), optimize=True)
print('wasser.png', os.path.getsize(os.path.join(OUT, 'wasser.png')))

# Wolken: 3D-Value-Noise auf der Kugel (nahtlos), R = grosse Wolkenfelder, G = Feinstruktur
rng = np.random.default_rng(7)
LAT_N = 64
lattice = rng.random((LAT_N, LAT_N, LAT_N)).astype(np.float32)
CW, CH = 2048, 1024
lon = (np.arange(CW) + 0.5) / CW * 2 * np.pi - np.pi
la = np.pi / 2 - (np.arange(CH) + 0.5) / CH * np.pi
LON, LA = np.meshgrid(lon, la)
P = np.stack([np.cos(LA) * np.sin(LON), np.sin(LA), np.cos(LA) * np.cos(LON)], -1).astype(np.float32)

def vnoise(p):
    i = np.floor(p).astype(np.int64)
    f = p - i
    f = f * f * (3 - 2 * f)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * (f[..., 2] if dz else 1 - f[..., 2])
                out = out + w * lattice[(i[..., 0] + dx) % LAT_N, (i[..., 1] + dy) % LAT_N, (i[..., 2] + dz) % LAT_N]
    return out

def fbm(p, octaves, base):
    tot, amp, norm = 0, 0.5, 0
    for o in range(octaves):
        tot = tot + amp * vnoise(p * base * (2.03 ** o) + o * 17.3)
        norm += amp
        amp *= 0.5
    return tot / norm

# Domain-Warping fuer wirbelige Wolkenformen
warp = np.stack([fbm(P + 3.1, 4, 1.6), fbm(P + 7.7, 4, 1.6), fbm(P + 11.3, 4, 1.6)], -1) - 0.5
big = fbm(P + warp * 1.4, 7, 2.4)
z = (big - big.mean()) / big.std()
alat = np.abs(LA) * 57.3
belt = 0.9 * np.exp(-(alat / 10) ** 2) + 0.9 * np.exp(-((alat - 55) / 13) ** 2) - 0.7 * np.exp(-((alat - 25) / 9) ** 2) - 0.6 * np.clip((alat - 70) / 12, 0, 1)
score = z + belt
c1 = np.clip((score - 0.45) / 1.5, 0, 1) ** 1.15
c2 = fbm(P, 5, 12.0)
c2 = np.clip((c2 - c2.mean()) / c2.std() * 0.25 + 0.5, 0, 1)
img = np.stack([c1 * 255, np.clip(c2, 0, 1) * 255, np.zeros_like(c1)], -1).astype(np.uint8)
Image.fromarray(img).save(os.path.join(OUT, 'wolken.webp'), quality=80, method=6)
print('wolken.webp', os.path.getsize(os.path.join(OUT, 'wolken.webp')), 'Bedeckung', float((c1 > 0.3).mean()))
