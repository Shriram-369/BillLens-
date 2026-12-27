"""Regenerate the compact historical brand index from the supplied CSV (optional)."""
import csv,sys,re,json,gzip,hashlib
from pathlib import Path
src=Path(sys.argv[1])
if hashlib.sha256(src.read_bytes()).hexdigest()!='1032846aa3e96db07631d1229ec3ec364e03cd505c1dcbd094f1ecd3f3fe75f5':
    sys.exit('Unexpected input. Review the mapping and source provenance first.')
rows=[]
seen=set()
def clean(s):
    return ' '.join(s.split())
with src.open(encoding='utf-8-sig',newline='') as f:
    for r in csv.DictReader(f):
        if r['Is_discontinued'].lower()!='false' or not r['name'].strip(): continue
        comp=r['salt_composition'] or ' + '.join(x for x in (r['short_composition1'],r['short_composition2']) if x.strip())
        row=list(map(clean,[r['name'],r['manufacturer_name'],r['pack_size_label'],comp]))
        k=tuple(s.casefold() for s in row)
        if k in seen:continue
        seen.add(k)
        rows.append([int(r['id']),*row])
rows.sort(key=lambda r:re.sub(r'[^a-z0-9.]+',' ',r[1].lower()).strip())
with gzip.open(Path(__file__).resolve().parents[1]/'data/brands.tsv.gz','wt',encoding='utf-8') as f:
    for row in rows:
        f.write('\t'.join(map(str,row))+'\n')
print(len(rows),'unique historical product rows')
