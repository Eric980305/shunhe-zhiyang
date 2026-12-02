"""Server-authoritative game economy, clock, idempotency and atomic neighbor theft."""

from __future__ import annotations

import hashlib
import json
import math
import sqlite3
import time
import uuid
from contextlib import closing, contextmanager
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from .material_state import MATERIAL_RULES, canonical_item_id, normalize_material_state
from .order_board import ORDER_RULES, refresh_orders, fulfill_order, current_offers, spend_order_energy
from .garden_life import LIFE_RULES, LIFE_ACTIONS, ensure_life, apply_life, order_ingot_reward
from .growth import (GROWTH_RULES, GROWTH_CAPABILITIES, ensure_growth, unlocked, award_badges, public_achievement,
                     record_harvest, record_delivery, level_gift, enter_garden,
                     leave_garden, acknowledge_notice)


class GameError(ValueError):
    pass


class GameStore:
    def __init__(
        self, path: Path, catalog: dict | None = None, clock=None, *,
        account_path: Path | None = None,
    ):
        self.path = Path(path)
        self.account_path = (
            Path(account_path).resolve() if account_path is not None else None
        )
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.catalog = catalog or json.loads(
            Path(__file__).with_name("catalog.json").read_text()
        )
        self.crops = {x["id"]: x for x in self.catalog["crops"]}
        self.recipes = {x["id"]: x for x in self.catalog["recipes"]}
        self.supplies = {x['id']: x for x in self.catalog.get('supplies', [])}
        self.legacy_recipes = {x['id']:x for x in self.catalog.get('legacyRecipes', [])}
        self.legacy_items = {x['id']:x for x in self.catalog.get('legacyItems', [])}
        self.other_materials = {x['id']:x for x in self.catalog.get('otherMaterials', [])}
        self.raw_items = {x['id']:x for x in self.catalog.get('rawItems', [])}
        self.items = {**self.crops, **self.legacy_items, **self.legacy_recipes, **self.raw_items, **self.recipes, **self.other_materials}
        self.tools = {x["id"]: x for x in self.catalog.get("tools", [])}
        self.pharmacy_rules = json.loads(
            Path(__file__).with_name("pharmacy-rules.json").read_text()
        )
        self.materials = {x["id"]: x for x in self.pharmacy_rules["materials"]}
        self.shop_rules = {
            "growth": GROWTH_CAPABILITIES,
            "revision": 2, "tools": list(self.tools.values()),
            "purchaseLimit": "affordable-coins", "autoPlant": "owned-seed-price-desc",
            "pharmacy": self.pharmacy_rules,
            "orders": ORDER_RULES,
            "friendDelivery": "visitor-inventory-single-reward-v1",
            "formulaSupplies": list(self.other_materials.values()),
            "materialSources": MATERIAL_RULES,
            "economy": self.catalog.get("economy", {}),
            "processing": MATERIAL_RULES["capability"],
            "workshop": {"revision": 1, "queue": "same-item-sequential",
                         "collection": "completed-units", "maxWorkstations": 6,
                         "maxAppend": 30, "cancel": "unfinished-refund"},
            "neighbors": {"revision": 1, "visit": "garden-scene",
                          "theft": "global-once-per-crop", "units": 1, "energy": 20},
        }
        self.patients = self.catalog["patients"]
        self.life_rules = LIFE_RULES
        self.land = self.catalog["land"]
        self.require(
            sorted(self.land["order"]) == list(range(12)), "土地顺序配置无效。"
        )
        self.clock = clock or (lambda: round(time.time() * 1000))
        with self.transaction() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS gardens (
                    owner TEXT PRIMARY KEY, garden_id TEXT UNIQUE NOT NULL,
                    alias TEXT NOT NULL, public INTEGER NOT NULL DEFAULT 0,
                    state TEXT NOT NULL, updated INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS commands (
                    owner TEXT, id TEXT, digest TEXT NOT NULL, notice TEXT NOT NULL,
                    PRIMARY KEY(owner,id));
                CREATE TABLE IF NOT EXISTS thefts (
                    thief TEXT, crop_id TEXT, victim TEXT, at INTEGER,
                    PRIMARY KEY(thief,crop_id));
                CREATE INDEX IF NOT EXISTS thefts_crop_id ON thefts(crop_id);
                CREATE TABLE IF NOT EXISTS ad_challenges (
                    nonce TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER,
                    rewarded INTEGER DEFAULT 0);
                CREATE TABLE IF NOT EXISTS ad_transactions (
                    id TEXT PRIMARY KEY, nonce TEXT NOT NULL, owner TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS garden_visits (
                    visitor TEXT NOT NULL, target TEXT NOT NULL, at INTEGER NOT NULL,
                    PRIMARY KEY(visitor,target));
                CREATE INDEX IF NOT EXISTS garden_visits_target ON garden_visits(target,at);
                CREATE TABLE IF NOT EXISTS garden_flower_gifts (
                    giver TEXT NOT NULL, target TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL,
                    PRIMARY KEY(giver,target,day));
                CREATE TABLE IF NOT EXISTS garden_onboarding (
                    owner TEXT PRIMARY KEY, seen_at INTEGER NOT NULL);
            """)

    @contextmanager
    def transaction(self):
        db = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        db.row_factory = sqlite3.Row
        try:
            db.execute("BEGIN IMMEDIATE")
            yield db
            if db.in_transaction:
                db.commit()
        except Exception:
            if db.in_transaction:
                db.rollback()
            raise
        finally:
            db.close()

    @staticmethod
    def empty_plot():
        return {
            "crop": None,
            "plantedAt": 0,
            "readyAt": 0,
            "harvestLeft": 0,
            "cropId": "",
        }

    def fresh(self, now):
        plots = [self.empty_plot() for _ in range(12)]
        plots[0] = {
            "crop": "bohe",
            "plantedAt": now,
            "readyAt": now + 8000,
            "harvestLeft": 5,
            "cropId": str(uuid.uuid4()),
        }
        state = {
            "version": 1,
            "level": 1,
            "coins": 280,
            "xp": 0,
            "energy": 120,
            "energyAt": now,
            "seeds": {"bohe": 6, "zisuye": 4},
            "items": {},
            "reserved": {},
            "tools": {},
            "pharmacy": self.fresh_pharmacy(),
            "plots": plots,
            "jobs": [],
            "orders": [0, 1, 2],
            "fulfilled": 0,
            "nextJob": 1,
            "public": False,
            "logs": [],
            "adDay": "",
            "adsToday": 0,
            "revision": 0,
        }
        ensure_life(state)
        ensure_growth(state, self.crops, now)
        return state

    @staticmethod
    def require(ok, message):
        if not ok:
            raise GameError(message)

    @staticmethod
    def fresh_pharmacy():
        return {"level": 1, "materials": {}, "active": False, "positions": {}}

    @staticmethod
    def area_key(job):
        return job.get("areaId") or "legacy:" + job["item"]

    def pharmacy_stage(self, state):
        return next(stage for stage in self.pharmacy_rules["levels"]
                    if stage["level"] == state["pharmacy"]["level"])

    def normalize_pharmacy(self, state):
        pharmacy = state.setdefault("pharmacy", self.fresh_pharmacy())
        retired = self.pharmacy_rules["retiredLevels"].get(str(pharmacy["level"]))
        if retired:
            old_level = pharmacy["level"]
            bag = pharmacy.setdefault("materials", {})
            for item, count in retired["refund"].items():
                bag[item] = bag.get(item, 0) + count
            pharmacy["level"] = retired["level"]
            pharmacy["retiredUpgrade"] = {"level": old_level, "refund": dict(retired["refund"])}

    def require_zone_space(self, state, recipe):
        kind = 'medicine' if recipe.get('stage') == 'medicine' else 'material'
        quota = self.pharmacy_stage(state)[kind + 'Areas']
        occupied = {self.area_key(j) for j in state['jobs']
                    if ('medicine' if self.recipes.get(j['item'], {}).get('stage') == 'medicine' else 'material') == kind}
        self.require(len(occupied) < quota, ('药物加工区' if kind == 'medicine' else '药材加工区') + '已满，请先领取或扩建。')

    def pharmacy_positions(self, state):
        keys = list(dict.fromkeys(self.area_key(job) for job in state["jobs"]))
        previous = state["pharmacy"].get("positions", {})
        assigned, used = {}, set()
        for key in keys:
            position = previous.get(key)
            if type(position) is int and 0 <= position <= 9007199254740991 and position not in used:
                assigned[key] = position
                used.add(position)
        for key in keys:
            if key not in assigned:
                position = 0
                while position in used:
                    position += 1
                assigned[key] = position
                used.add(position)
        return assigned

    def sync_pharmacy_positions(self, state):
        state["pharmacy"]["positions"] = self.pharmacy_positions(state)

    def slots(self, level):
        return max(
            (
                stage["total"]
                for stage in self.land["stages"]
                if level >= stage["level"]
            ),
            default=0,
        )

    def open_plots(self, level):
        return self.land["order"][: self.slots(level)]

    def refresh(self, state, now):
        normalize_material_state(state)
        ensure_growth(state, self.crops, now)
        state.setdefault("tools", {})
        ensure_life(state)
        self.normalize_pharmacy(state)
        self.sync_pharmacy_positions(state)
        if state["energy"] >= 120:
            state["energyAt"] = max(now, state["energyAt"])
        else:
            elapsed = max(0, now - state["energyAt"])
            gained = elapsed // 180000
            state["energy"] = min(120, state["energy"] + gained)
            state["energyAt"] = (
                max(now, state["energyAt"])
                if state["energy"] == 120
                else state["energyAt"] + gained * 180000
            )
        day = (
            datetime.fromtimestamp(now / 1000, ZoneInfo("Asia/Shanghai"))
            .date()
            .isoformat()
        )
        if state["adDay"] != day:
            state.update(adDay=day, adsToday=0)
        return state

    def load(self, db, owner, now):
        row = db.execute("SELECT * FROM gardens WHERE owner=?", (owner,)).fetchone()
        if row is None:
            alias = "药友-未命名"
            db.execute(
                "INSERT INTO gardens VALUES(?,?,?,?,?,?)",
                (
                    owner,
                    str(uuid.uuid4()),
                    alias,
                    0,
                    json.dumps(self.fresh(now), ensure_ascii=False),
                    now,
                ),
            )
            row = db.execute("SELECT * FROM gardens WHERE owner=?", (owner,)).fetchone()
        return row, self.refresh(json.loads(row["state"]), now)

    def display_alias(self, row):
        # Existing gardens resolve current account names. WeChat accounts share
        # a generated username; their chosen display name lives in nickname.
        if self.account_path is None:
            return row["alias"]
        display_name = ""
        if self.account_path.is_file():
            with closing(sqlite3.connect(
                self.account_path.as_uri() + "?mode=ro", uri=True
            )) as accounts:
                account = accounts.execute(
                    "SELECT username,nickname FROM users WHERE id=?", (row["owner"],)
                ).fetchone()
                if account is not None:
                    username, nickname = (
                        value.strip() if isinstance(value, str) else ""
                        for value in account
                    )
                    display_name = (
                        username if username and username != "微信用户" else nickname
                    )
        if display_name == "微信用户":
            display_name = ""
        return "药友-" + (display_name or "未命名")

    @staticmethod
    def save(db, owner, state, now):
        db.execute(
            "UPDATE gardens SET state=?,public=?,updated=? WHERE owner=?",
            (json.dumps(state, ensure_ascii=False), int(state["public"]), now, owner),
        )

    @staticmethod
    def log(state, kind, text, now):
        state["logs"].insert(0, {"type": kind, "text": text, "at": now})
        state["logs"] = state["logs"][:30]

    def state(self, owner):
        now = self.clock()
        with self.transaction() as db:
            row, state = self.load(db, owner, now)
            self.save(db, owner, state, now)
            return {
                "state": state,
                "gardenId": row["garden_id"],
                "alias": self.display_alias(row),
                "serverNow": now,
                "land": self.land,
                "shop": self.shop_rules,
                "life": self.life_rules,
                "onboarding": {"version": 1, "seen": db.execute(
                    "SELECT 1 FROM garden_onboarding WHERE owner=?", (owner,)
                ).fetchone() is not None},
            }

    def mark_guide_seen(self, owner):
        with self.transaction() as db:
            db.execute("INSERT OR IGNORE INTO garden_onboarding(owner,seen_at) VALUES(?,?)", (owner, self.clock()))
        return {"version": 1, "seen": True}

    def arrive(self, owner, collected, visit_id, acknowledged_notices=(), departure_id=None):
        self.require(isinstance(collected, list) and len(collected) <= len(self.crops), "识草记录数量无效。")
        self.require(all(isinstance(item, str) and item in self.crops for item in collected), "识草记录包含未知本草。")
        now = self.clock()
        with self.transaction() as db:
            _, state = self.load(db, owner, now)
            for notice_id in acknowledged_notices:
                acknowledge_notice(state, notice_id)
            if departure_id:
                leave_garden(state, self.crops, departure_id, now)
            notice = enter_garden(state, self.crops, collected, visit_id, now, str(uuid.uuid4()))
            state["revision"] += 1
            self.save(db, owner, state, now)
            return {"state": state, "serverNow": now, "land": self.land,
                    "shop": self.shop_rules, "life": self.life_rules,
                    "arrivalNotice": notice, "visitId": visit_id}

    def acknowledge_arrival(self, owner, notice_id):
        now = self.clock()
        with self.transaction() as db:
            _, state = self.load(db, owner, now)
            confirmed = acknowledge_notice(state, notice_id)
            self.save(db, owner, state, now)
            return {"acknowledged": confirmed}

    def depart(self, owner, visit_id):
        now = self.clock()
        with self.transaction() as db:
            _, state = self.load(db, owner, now)
            saved = leave_garden(state, self.crops, visit_id, now)
            if saved:
                self.save(db, owner, state, now)
            return {"saved": saved}

    def action(self, owner, action_id, action, *, economy_revision=2):
        now = self.clock()
        fingerprint = hashlib.sha256(
            json.dumps(action, sort_keys=True).encode()
        ).hexdigest()
        with self.transaction() as db:
            row, state = self.load(db, owner, now)
            previous = db.execute(
                "SELECT * FROM commands WHERE owner=? AND id=?", (owner, action_id)
            ).fetchone()
            if previous:
                self.require(
                    previous["digest"] == fingerprint,
                    "操作编号已用于其他操作，请刷新。",
                )
                return {
                    "state": state,
                    "notice": previous["notice"],
                    "replayed": True,
                    "serverNow": now,
                    "land": self.land,
                    "shop": self.shop_rules,
                    "life": self.life_rules,
                }
            # An acknowledged command can always replay without charging twice.
            # A fresh money transaction must use the prices shown by this client.
            if action["type"] in {"buy", "buy_supply", "sell", "order", "fulfill_order", "deliver_friend_order"}:
                self.require(economy_revision == self.catalog.get("economy", {}).get("revision", 2),
                             "药园价格已更新，请使用3.0.33或更新版本；已有库存、任务和订单报价会保留。")
            notice = self.apply(db, owner, self.display_alias(row), state, action, now)
            award_badges(state, now)
            self.sync_pharmacy_positions(state)
            state["revision"] += 1
            self.log(state, action["type"], notice, now)
            self.save(db, owner, state, now)
            db.execute(
                "INSERT INTO commands VALUES(?,?,?,?)",
                (owner, action_id, fingerprint, notice),
            )
            # Bounded idempotency history per game account; no consultation content.
            db.execute(
                "DELETE FROM commands WHERE owner=? AND rowid NOT IN (SELECT rowid FROM commands WHERE owner=? ORDER BY rowid DESC LIMIT 2000)",
                (owner, owner),
            )
            return {
                "state": state,
                "notice": notice,
                "serverNow": now,
                "land": self.land,
                "shop": self.shop_rules,
                "life": self.life_rules,
            }

    def apply(self, db, owner, alias, state, a, now):
        kind = a["type"]
        quantity = a.get("count", 1)
        purchasing = kind in {"buy", "buy_tool", "buy_material", "buy_supply", "start_area", "exchange_ingots", "exchange_coins"}
        maximum = 9007199254740991 if purchasing else 30
        self.require(type(quantity) is int and 1 <= quantity <= maximum,
                     "请输入大于0的整数。" if purchasing else "请选择1至30份。")
        if kind == "select_badge":
            badge_id = a.get("item")
            self.require(quantity == 1 and (badge_id == '' or badge_id in state["growth"]["badges"]), "请先获得这枚徽章。")
            state["growth"]["selectedBadge"] = badge_id
            state["growth"]["badgeHidden"] = badge_id == ''
            return "已取消佩戴，徽章仍在收藏中" if badge_id == '' else "已佩戴这枚成就徽章"
        if kind in LIFE_ACTIONS:
            try:
                return apply_life(state, a)
            except ValueError as error:
                raise GameError(str(error)) from error
        if kind == "deliver_friend_order":
            self.require(quantity == 1 and state["public"], "请先加入邻里互动。")
            target = db.execute("SELECT * FROM gardens WHERE garden_id=? AND public=1 AND owner<>?", (a.get("target"), owner)).fetchone()
            self.require(target, "对方药园暂不可访问。")
            receiver = self.refresh(json.loads(target["state"]), now)
            notice = fulfill_order(receiver, a.get("offerId"), self.patients, self.items, self.require, payer=state, now=now)
            receiver["revision"] += 1
            self.log(receiver, "friend_delivery", alias + "帮忙交付了药堂订单", now)
            self.save(db, target["owner"], receiver, now)
            db.execute("INSERT INTO garden_visits VALUES(?,?,?) ON CONFLICT(visitor,target) DO UPDATE SET at=MAX(at,excluded.at)", (owner, target["owner"], now))
            return "已用自己的背包帮好友交付。" + notice
        if kind == "give_flower":
            self.require(quantity == 1 and state["public"], "请先加入邻里互动，每次赠送一朵桃花。")
            target = db.execute("SELECT * FROM gardens WHERE garden_id=? AND public=1", (a.get("target"),)).fetchone()
            self.require(target and target["owner"] != owner, "对方药园暂不可访问。")
            day = datetime.fromtimestamp(now / 1000, ZoneInfo("Asia/Shanghai")).date().isoformat()
            self.require(not db.execute("SELECT 1 FROM garden_flower_gifts WHERE giver=? AND target=? AND day=?", (owner, target["owner"], day)).fetchone(), "今天已经送过这家药园，明天再来。")
            receiver = self.refresh(json.loads(target["state"]), now)
            self.require(receiver["peach"]["received"] < 9007199254740991, "对方桃花数量已达上限。")
            receiver["peach"]["received"] += 1
            receiver["revision"] += 1
            self.log(receiver, "flower", alias + "赠你1朵桃花", now)
            self.save(db, target["owner"], receiver, now)
            db.execute("INSERT INTO garden_flower_gifts VALUES(?,?,?,?)", (owner, target["owner"], day, now))
            db.execute("INSERT INTO garden_visits VALUES(?,?,?) ON CONFLICT(visitor,target) DO UPDATE SET at=MAX(at,excluded.at)", (owner, target["owner"], now))
            return "已赠送1朵桃花，不扣除自己的桃花"
        crop = self.crops.get(a.get("item"))
        item = self.items.get(a.get("item"))

        def change(bag, name, amount):
            if bag in {"items", "reserved"}:
                name = canonical_item_id(name)
            state[bag][name] = state[bag].get(name, 0) + amount

        def plant(index, seed=None):
            seed = crop if seed is None else seed
            self.require(unlocked(seed, state, self.items), "该药苗尚未解锁。")
            self.require(seed.get("acquisition") != "source", "该材料通过采办获得，不种植药苗。")
            self.require(
                type(index) is int and index in self.open_plots(state["level"]),
                "该土地尚未解锁。",
            )
            self.require(
                not state["plots"][index]["crop"], "这块地正在生长，请先采收。"
            )
            self.require(
                state["seeds"].get(seed["id"], 0) > 0, "药苗不足，可去商城购买。"
            )
            change("seeds", seed["id"], -1)
            state["plots"][index] = {
                "crop": seed["id"],
                "plantedAt": now,
                "readyAt": now + seed["seconds"] * 1000,
                "harvestLeft": seed["yield"],
                "cropId": str(uuid.uuid4()),
            }

        def harvest(index):
            self.require(type(index) is int and 0 <= index < 12, "土地不存在。")
            plot = state["plots"][index]
            self.require(plot["crop"] and now >= plot["readyAt"], "药材还未成熟。")
            amount = plot["harvestLeft"]
            change("items", self.crops[plot["crop"]].get("harvestId", "raw_"+plot["crop"]), amount)
            record_harvest(state, plot["crop"], amount)
            state["xp"] += amount
            state["plots"][index] = self.empty_plot()
            return amount

        if kind == "buy_supply":
            supply = self.other_materials.get(a.get('item'))
            self.require(supply and supply.get('acquisition')=='source' and unlocked(supply,state,self.items), "商城只出售其他药材；成熟药草由药苗种植获得，饮片在药坊加工。")
            self.require(state['coins'] >= supply['price'] * quantity, "铜钱不足。")
            state['coins'] -= supply['price'] * quantity
            change('items', supply['id'], quantity)
            return f"已采办{quantity}份{supply['name']}"
        if kind == "buy_material":
            material = self.materials.get(a.get("item"))
            self.require(material, "建材不存在。")
            self.require(state["coins"] >= material["price"] * quantity, "铜钱不足。")
            state["coins"] -= material["price"] * quantity
            bag = state["pharmacy"]["materials"]
            bag[material["id"]] = bag.get(material["id"], 0) + quantity
            state["pharmacy"]["active"] = True
            return f"已购入{quantity}份{material['name']}"
        if kind == "upgrade_pharmacy":
            next_stage = next((stage for stage in self.pharmacy_rules["levels"]
                               if stage["level"] == state["pharmacy"]["level"] + 1), None)
            self.require(quantity == 1 and next_stage, "药坊已达最高等级。")
            bag = state["pharmacy"]["materials"]
            for name, needed in next_stage["cost"].items():
                self.require(bag.get(name, 0) >= needed,
                             self.materials[name]["name"] + "不足，可去商城购买建材。")
            for name, needed in next_stage["cost"].items():
                bag[name] -= needed
            state["pharmacy"].update(level=next_stage["level"], active=True)
            return f"药坊升至{next_stage['level']}级，加工区域扩至{next_stage['areas']}个"
        if kind == "start_area":
            recipe = self.recipes.get(a.get("item"))
            self.require(unlocked(recipe, state, self.items), "配方尚未解锁。")
            positions = self.pharmacy_positions(state)
            total = self.pharmacy_stage(state)["areas"]
            area = a.get("area")
            if area is None:
                area = next((index for index in range(total) if index not in positions.values()), None)
                self.require(area is not None, "加工区域已满，请先领取或升级药坊。")
            self.require(type(area) is int and 0 <= area < total, "该加工区尚未开放。")
            self.require(area not in positions.values(), "该加工区已被占用，请选择空闲加工区。")
            self.require_zone_space(state, recipe)
            limit = self.pharmacy_rules["limits"][recipe["id"]]
            self.require(quantity <= limit, recipe["name"] + f"每个加工区最多{limit}份。")
            for name, n in recipe["ingredients"].items():
                self.require(state["items"].get(name, 0) >= n * quantity,
                             self.items[name]["name"] + "不足")
            fee = quantity * self.pharmacy_rules["feePerUnit"]
            self.require(state["coins"] >= fee, "加工费用不足。")
            for name, n in recipe["ingredients"].items():
                change("items", name, -n * quantity)
            state["coins"] -= fee
            state["pharmacy"]["active"] = True
            job_id = str(uuid.uuid4())
            state["jobs"].append({
                "id": job_id, "areaId": job_id, "capacity": limit,
                "item": recipe["id"], "count": quantity, "collected": 0,
                "startedAt": now, "seconds": recipe["seconds"],
            })
            state["pharmacy"]["positions"][job_id] = area
            return f"加工区{area + 1}开始制作{quantity}份{recipe['name']}"
        if kind == "buy_tool":
            tool = self.tools.get(a.get("item"))
            self.require(tool and tool["unlock"] <= state["level"], "该道具尚未解锁。")
            self.require(state["coins"] >= tool["price"] * quantity, "铜钱不足。")
            state["coins"] -= tool["price"] * quantity
            change("tools", tool["id"], quantity)
            return f"已购入{quantity}份{tool['name']}"
        if kind == "use_tool":
            tool = self.tools.get(a.get("item"))
            self.require(
                tool and quantity == 1 and state["tools"].get(tool["id"], 0) > 0,
                "道具数量不足。",
            )
            if tool["target"] == "plot":
                index = a.get("plot")
                self.require(type(index) is int and 0 <= index < 12, "土地不存在。")
                plot = state["plots"][index]
                self.require(
                    plot["crop"] and plot["readyAt"] > now, "请选择正在生长的药材。"
                )
                plot["readyAt"] = max(now, plot["readyAt"] - tool["seconds"] * 1000)
            else:
                job = next(
                    (job for job in state["jobs"] if job["id"] == a.get("job")), None
                )
                self.require(
                    job
                    and job["startedAt"] + job["count"] * job["seconds"] * 1000 > now,
                    "请选择未完成的加工任务。",
                )
                remaining = (
                    job["startedAt"] + job["count"] * job["seconds"] * 1000 - now
                )
                job["startedAt"] -= min(tool["seconds"] * 1000, remaining)
            change("tools", tool["id"], -1)
            return "已使用" + tool["name"]
        if kind == "plant":
            plant(a.get("plot"))
            return "已种下" + crop.get("seedName", crop["name"] + "苗")
        if kind == "plant_all":
            n = 0
            seeds = sorted(
                (seed for seed in self.crops.values() if unlocked(seed, state, self.items) and seed.get("acquisition") != "source"
                 and state["seeds"].get(seed["id"], 0) > 0),
                key=lambda seed: seed["seedPrice"], reverse=True,
            )
            for i in self.open_plots(state["level"]):
                if not state["plots"][i]["crop"]:
                    seed = next((seed for seed in seeds if state["seeds"].get(seed["id"], 0) > 0), None)
                    if seed is None:
                        break
                    plant(i, seed)
                    n += 1
            self.require(n, "没有可种的空地或药苗不足。")
            return f"已种植{n}畦"
        if kind == "harvest":
            return f"收获{harvest(a.get('plot'))}份成熟原料"
        if kind == "harvest_all":
            n = sum(
                harvest(i)
                for i in range(12)
                if state["plots"][i]["crop"] and now >= state["plots"][i]["readyAt"]
            )
            self.require(n, "尚无成熟药材。")
            return f"收获{n}份成熟原料"
        if kind == "buy":
            self.require(unlocked(crop, state, self.items), "该药苗尚未解锁。")
            self.require(state["coins"] >= crop["seedPrice"] * quantity, "铜钱不足。")
            state["coins"] -= crop["seedPrice"] * quantity
            sourced = crop.get("acquisition") == "source"
            change("items" if sourced else "seeds", crop["id"], quantity)
            return "已采办规范材料" if sourced else "已补充药苗"
        if kind in {"reserve", "unreserve"}:
            self.require(item, "物品不存在。")
            state["reserved"][item["id"]] = quantity if kind == "reserve" else 0
            return f"已保留{quantity}份" if kind == "reserve" else "已取消保留"
        if kind == "sell":
            self.require(item, "物品不存在。")
            self.require(
                state["items"].get(item["id"], 0) - state["reserved"].get(item["id"], 0)
                >= quantity,
                "可出售数量不足，保留的物品不会卖出。",
            )
            change("items", item["id"], -quantity)
            state["coins"] += item["price"] * quantity
            return f"出售获得{item['price'] * quantity}铜钱"
        if kind == "produce":
            self.require(not state["pharmacy"]["active"]
                         and not any(job.get("areaId") for job in state["jobs"]),
                         "药坊已启用独立加工区，请更新客户端后从＋添加制作。")
            recipe = self.recipes.get(a.get("item"))
            self.require(
                unlocked(recipe, state, self.items), "配方尚未解锁。"
            )
            queue = [job for job in state["jobs"] if job["item"] == recipe["id"]]
            tail = max(queue, key=lambda job: job["startedAt"] + job["count"] * job["seconds"] * 1000, default=None)
            if not tail:
                self.require_zone_space(state, recipe)
            self.require(tail or len({job["item"] for job in state["jobs"]}) < 6,
                         "药坊工位已满，请先领取。")
            self.require(not tail or tail["count"] + quantity <= 9007199254740991,
                         "队列数量过多，请先领取。")
            for name, n in recipe["ingredients"].items():
                self.require(
                    state["items"].get(name, 0) >= n * quantity,
                    self.items[name]["name"] + "不足",
                )
            self.require(state["coins"] >= quantity * 2, "加工费用不足。")
            for name, n in recipe["ingredients"].items():
                change("items", name, -n * quantity)
            state["coins"] -= quantity * 2
            if tail:
                # Completed work is retained; idle time cannot prepay new units.
                tail["startedAt"] = max(tail["startedAt"], now - tail["count"] * tail["seconds"] * 1000)
                tail["count"] += quantity
            else:
                state["jobs"].append({
                    "id": str(uuid.uuid4()),
                    "item": recipe["id"],
                    "count": quantity,
                    "collected": 0,
                    "startedAt": now,
                    "seconds": recipe["seconds"],
                })
            return f"{'已追加' if tail else '开始加工'}{quantity}份{recipe['name']}"
        if kind == "cancel_job":
            target = next((job for job in state["jobs"] if job["id"] == a.get("job")), None)
            self.require(target and quantity == 1, "加工任务不存在。")
            recipe = self.recipes.get(target["item"]) or self.legacy_recipes[target["item"]]
            refunded = 0
            for job in state["jobs"]:
                if self.area_key(job) != self.area_key(target):
                    continue
                produced = max(job["collected"], min(job["count"], max(
                    0, (now - job["startedAt"]) // (job["seconds"] * 1000)
                )))
                unfinished = job["count"] - produced
                refunded += unfinished
                for name, n in recipe["ingredients"].items():
                    change("items", name, n * unfinished)
                state["coins"] += unfinished * 2
                job["count"] = produced
            pending = {self.area_key(job) for job in state["jobs"] if job["collected"] < job["count"]}
            state["jobs"] = [job for job in state["jobs"] if self.area_key(job) in pending]
            self.require(refunded, "任务已完成，请直接领取药物。")
            return f"已停止{refunded}份制作，原料与加工费已退回"
        if kind in {"collect", "collect_all"}:
            n = 0
            target = next((job for job in state["jobs"] if job["id"] == a.get("job")), None)
            for job in state["jobs"]:
                if kind == "collect_all" or target and self.area_key(job) == self.area_key(target):
                    ready = max(
                        0,
                        min(
                            job["count"],
                            (now - job["startedAt"]) // (job["seconds"] * 1000),
                        )
                        - job["collected"],
                    )
                    if ready:
                        change("items", job["item"], ready)
                        job["collected"] += ready
                        n += ready
                        state["xp"] += ready * 3
            pending = {self.area_key(job) for job in state["jobs"] if job["collected"] < job["count"]}
            state["jobs"] = [job for job in state["jobs"] if self.area_key(job) in pending]
            self.require(n, "暂时没有已完成的药物。")
            return f"{n}份药物已收入背包"
        if kind in {"refresh_orders", "fulfill_order"}:
            self.require(quantity == 1, "每次只能处理一张订单或刷新一次。")
            if kind == "refresh_orders":
                return refresh_orders(state, a.get("generation"), self.patients, self.items, self.require)
            return fulfill_order(state, a.get("offerId"), self.patients, self.items, self.require, now=now)
        if kind == "order":
            self.require(not state.get("clinicOrders", {}).get("active"), "药堂已更新，请更新客户端后按新清单交付。")
            slot = a.get("slot")
            self.require(type(slot) is int and 0 <= slot < 3, "订单不存在。")
            self.require(
                a.get("order", state["orders"][slot]) == state["orders"][slot],
                "订单已更新，请查看新订单。",
            )
            legacy_index = state["orders"][slot] % len(self.patients)
            order = self.patients[legacy_index]
            needed = self.items[order["item"]]
            self.require(
                unlocked(needed, state, self.items), "该学习订单需要更高药园等级。"
            )
            self.require(
                state["items"].get(order["item"], 0) >= order["count"],
                needed["name"] + "数量不足",
            )
            spend_order_energy(state, self.require, now)
            change("items", order["item"], -order["count"])
            base = needed["price"] * order["count"]
            state["coins"] += base + order["bonus"]
            state["ingots"] += order_ingot_reward(order)
            state["xp"] += order["xp"]
            state["orders"][slot] = (state["orders"][slot] + 1) % len(self.patients)
            state["fulfilled"] += 1
            record_delivery(state, "legacy-" + str(legacy_index))
            return f"获得基础价{base} + 奖励{order['bonus']}铜钱"
        if kind == "upgrade":
            level = state["level"]
            self.require(level < 30, "已达当前最高等级。")
            self.require(
                state["xp"] >= level * 20, "历练不足，采收、加工和订单可获得历练。"
            )
            cost = 80 + level * level * 15
            self.require(state["coins"] >= cost, "铜钱不足。")
            state["coins"] -= cost
            state["level"] += 1
            state["coins"] += 30
            gifts = []
            for c in self.crops.values():
                if c["unlock"] == state["level"]:
                    gift = level_gift(state, c)
                    if gift:
                        gifts.append(gift)
            state["growth"]["lastLevelGifts"] = gifts
            expanded = self.slots(state["level"]) - self.slots(state["level"] - 1)
            compensation = sum(gift.get("value", 0) for gift in gifts if gift["compensated"])
            notice = f"升至{state['level']}级，奖励30铜钱和本级礼包" + (f"；重复解锁礼包已等价补偿{compensation}铜钱价值" if compensation else "")
            return notice + (f"，新增{expanded}畦土地" if expanded else "")
        if kind == "public":
            self.require(type(a.get("enabled")) is bool, "请选择是否加入邻里互动。")
            state["public"] = a["enabled"]
            return (
                "已加入邻里药园，成熟药材可被互偷"
                if state["public"]
                else "已关闭邻里互访"
            )
        if kind == "steal":
            self.require(quantity == 1, "每畦每轮只可偷取1份。")
            self.require(state["public"], "请先加入邻里互动。")
            self.require(state["energy"] >= 20, "体力不足，每次偷药材消耗20体力。")
            target = db.execute(
                "SELECT * FROM gardens WHERE garden_id=? AND public=1",
                (a.get("target"),),
            ).fetchone()
            self.require(target and target["owner"] != owner, "对方药园暂不可访问。")
            victim = self.refresh(json.loads(target["state"]), now)
            index = a.get("plot")
            self.require(
                type(index) is int and 0 <= index < 12,
                "土地不存在。",
            )
            plot = victim["plots"][index]
            self.require(
                plot["crop"]
                and plot["cropId"] == a.get("cropId")
                and now >= plot["readyAt"],
                "这份药材尚未成熟或已被采收。",
            )
            self.require(
                not db.execute(
                    "SELECT 1 FROM thefts WHERE crop_id=? LIMIT 1",
                    (plot["cropId"],),
                ).fetchone(),
                "这一畦已被偷过，其他药友也不能再偷。",
            )
            protected = math.ceil(self.crops[plot["crop"]]["yield"] * 0.8)
            self.require(plot["harvestLeft"] > protected, "这一畦剩余药材已受保护。")
            state["energy"] -= 20
            if state["energy"] == 100:
                state["energyAt"] = max(now, state["energyAt"])
            change("items", self.crops[plot["crop"]].get("harvestId", "raw_"+plot["crop"]), 1)
            plot["harvestLeft"] -= 1
            db.execute(
                "INSERT INTO thefts VALUES(?,?,?,?)",
                (owner, plot["cropId"], target["owner"], now),
            )
            self.log(
                victim,
                "stolen",
                alias + "偷走1份" + self.crops[plot["crop"]]["name"],
                now,
            )
            victim["revision"] += 1
            self.save(db, target["owner"], victim, now)
            return "偷到1份" + self.crops[plot["crop"]]["name"] + "，消耗20体力"
        raise GameError("未知游戏操作。")

    def public_plot(self, db, index, plot, now):
        """Only public crop fields; historical claims belong to the crop, not visitor."""
        crop = self.crops.get(plot["crop"])
        stolen = bool(crop and (plot["harvestLeft"] < crop["yield"] or db.execute(
            "SELECT 1 FROM thefts WHERE crop_id=? LIMIT 1", (plot["cropId"],)
        ).fetchone()))
        status = "empty" if not crop else "stolen" if stolen else "mature" if now >= plot["readyAt"] else "growing"
        return {
            "index": index, "crop": plot["crop"], "cropId": plot["cropId"],
            "plantedAt": plot["plantedAt"], "readyAt": plot["readyAt"],
            "harvestLeft": plot["harvestLeft"], "stolen": stolen, "status": status,
            "canSteal": status == "mature" and plot["harvestLeft"] > math.ceil(crop["yield"] * .8),
        }

    def neighbors(self, owner):
        now = self.clock()
        with self.transaction() as db:
            _, own = self.load(db, owner, now)
            self.require(own["public"], "请先加入邻里互动。")
            rows = db.execute(
                "SELECT * FROM gardens WHERE public=1 AND owner<>? ORDER BY updated DESC LIMIT 30",
                (owner,),
            ).fetchall()
            result = []
            for row in rows:
                state = json.loads(row["state"])
                ensure_growth(state, self.crops, now)
                plots = [self.public_plot(db, i, plot, now)
                         for i, plot in enumerate(state["plots"]) if plot["crop"]]
                result.append(
                    {
                        "id": row["garden_id"],
                        "alias": self.display_alias(row),
                        "level": state["level"],
                        "plots": plots,
                        **public_achievement(state),
                    }
                )
            return result

    def visit(self, owner, garden_id):
        now = self.clock()
        with self.transaction() as db:
            _, own = self.load(db, owner, now)
            self.require(own["public"], "请先加入邻里互动。")
            row = db.execute("SELECT * FROM gardens WHERE garden_id=? AND public=1 AND owner<>?",
                             (garden_id, owner)).fetchone()
            self.require(row, "对方药园暂不可访问。")
            state = self.refresh(json.loads(row["state"]), now)
            day = datetime.fromtimestamp(now / 1000, ZoneInfo("Asia/Shanghai")).date().isoformat()
            gifted = bool(db.execute("SELECT 1 FROM garden_flower_gifts WHERE giver=? AND target=? AND day=?", (owner, row["owner"], day)).fetchone())
            return {
                "garden": {"id": row["garden_id"], "alias": self.display_alias(row), "level": state["level"],
                           "plots": [self.public_plot(db, i, plot, now) for i, plot in enumerate(state["plots"])],
                           "decorations": state["decorations"]["placed"],
                           "flowers": {"received": state["peach"]["received"], "giftedToday": gifted},
                           "orders": [{**offer, "deliverable": all(unlocked(self.items.get(item), state, self.items) for item in offer['needs'])} for offer in current_offers(state, self.patients, self.items)],
                           "friendDelivery": "visitor-inventory-single-reward-v1",
                           **public_achievement(state)},
                "serverNow": now, "neighborRules": self.shop_rules["neighbors"], "life": self.life_rules,
            }

    def record_visit(self, owner, garden_id):
        now = self.clock()
        with self.transaction() as db:
            _, own = self.load(db, owner, now)
            self.require(own["public"], "请先加入邻里互动。")
            target = db.execute("SELECT owner FROM gardens WHERE garden_id=? AND public=1 AND owner<>?", (garden_id, owner)).fetchone()
            self.require(target, "对方药园暂不可访问。")
            db.execute("INSERT INTO garden_visits VALUES(?,?,?) ON CONFLICT(visitor,target) DO UPDATE SET at=MAX(at,excluded.at)", (owner, target["owner"], now))
        return {"recorded": True}

    def peach_visitors(self, owner, page=1):
        with self.transaction() as db:
            _, own = self.load(db, owner, self.clock())
            total = db.execute("SELECT COUNT(*) FROM garden_visits WHERE target=?", (owner,)).fetchone()[0]
            page = min(max(1, page), max(1, math.ceil(total / 10)))
            rows = db.execute("""SELECT g.*,v.at AS visited_at,
                (SELECT COUNT(*) FROM garden_flower_gifts f WHERE f.giver=v.visitor AND f.target=v.target) AS flowers
                FROM garden_visits v JOIN gardens g ON g.owner=v.visitor WHERE v.target=?
                ORDER BY v.at DESC,g.garden_id LIMIT 10 OFFSET ?""", (owner, (page - 1) * 10)).fetchall()
            return {"visitors": [{"id": row["garden_id"], "alias": self.display_alias(row), "level": json.loads(row["state"])["level"], "at": row["visited_at"], "gifted": row["flowers"], "public": bool(row["public"])} for row in rows],
                    "page": page, "pages": max(1, math.ceil(total / 10)), "total": total, "received": own["peach"]["received"], "serverNow": self.clock()}

    def ad_challenge(self, owner):
        now = self.clock()
        with self.transaction() as db:
            _, state = self.load(db, owner, now)
            self.require(state["energy"] < 120, "体力已满，无需观看广告。")
            self.require(state["adsToday"] < 10, "今日广告奖励次数已用完。")
            nonce = str(uuid.uuid4())
            db.execute(
                "DELETE FROM ad_challenges WHERE expires<? AND rewarded=0", (now,)
            )
            db.execute(
                "INSERT INTO ad_challenges VALUES(?,?,?,0)",
                (nonce, owner, now + 300000),
            )
            return nonce

    def ad_reward(self, owner, nonce, transaction_id):
        now = self.clock()
        with self.transaction() as db:
            old = db.execute(
                "SELECT * FROM ad_transactions WHERE id=?", (transaction_id,)
            ).fetchone()
            if old:
                return old["owner"] == owner and old["nonce"] == nonce
            challenge = db.execute(
                "SELECT * FROM ad_challenges WHERE nonce=? AND owner=?", (nonce, owner)
            ).fetchone()
            if not challenge or challenge["rewarded"] or challenge["expires"] < now:
                return False
            _, state = self.load(db, owner, now)
            if state["adsToday"] >= 10:
                return False
            state["energy"] = min(120, state["energy"] + 10)
            state["adsToday"] += 1
            state["revision"] += 1
            self.log(state, "ad", "完整观看广告，获得10体力", now)
            self.save(db, owner, state, now)
            db.execute("UPDATE ad_challenges SET rewarded=1 WHERE nonce=?", (nonce,))
            db.execute(
                "INSERT INTO ad_transactions VALUES(?,?,?)",
                (transaction_id, nonce, owner),
            )
            return True

    def ad_status(self, owner, nonce):
        with self.transaction() as db:
            row = db.execute(
                "SELECT rewarded FROM ad_challenges WHERE nonce=? AND owner=?",
                (nonce, owner),
            ).fetchone()
            return bool(row and row["rewarded"])
