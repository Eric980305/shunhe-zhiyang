"""New procurement sources obey the existing atomic purchase/processing contract."""
import uuid
import sys
from pathlib import Path
import pytest
sys.path.insert(0,str(Path(__file__).parents[1]))
from server.store import GameStore,GameError

@pytest.mark.parametrize('name',['huashi','quanxie','haima','lubian'])
def test_purchased_source_quality_processing_and_replay(tmp_path,name):
    clock=[1800000000000]
    store=GameStore(tmp_path/'sources.sqlite3',clock=lambda:clock[0])
    store.state('source-player')
    with store.transaction() as db:
        _,s=store.load(db,'source-player',clock[0]);s.update(level=30,coins=10000)
        store.save(db,'source-player',s,clock[0])
    raw='source_'+name;prepared='prepared_'+name;purchase=str(uuid.uuid4())
    result=store.action('source-player',purchase,{'type':'buy_supply','item':prepared,'count':2})
    assert result['state']['items'][prepared]==2
    assert result['state']['coins']==10000-store.items[prepared]['price']*2
    assert store.action('source-player',purchase,{'type':'buy_supply','item':prepared,'count':2})['replayed']
    before=store.state('source-player')['state']
    with pytest.raises(GameError):store.action('source-player',str(uuid.uuid4()),{'type':'buy_supply','item':raw})
    with pytest.raises(GameError):store.action('source-player',str(uuid.uuid4()),{'type':'start_area','item':prepared})
    assert store.state('source-player')['state']==before
