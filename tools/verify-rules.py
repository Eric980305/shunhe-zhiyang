from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
canonical=ROOT/'backend/src/wellness_backend/herb_garden'
fixtures=ROOT/'tools/garden/server'
for p in fixtures.glob('*.json'):
 assert p.read_bytes()==(canonical/p.name).read_bytes(),p.name
print('Game parity fixtures match canonical backend rules')
