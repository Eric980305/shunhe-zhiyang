"""Garden-only decoration placement and cumulative, once-per-tier flower rewards."""

import copy
import json
from functools import lru_cache
from pathlib import Path

LIFE_RULES = json.loads(Path(__file__).with_name("garden-life-rules.json").read_text())
DECORATIONS = {item["id"]: item for item in LIFE_RULES["items"]}
LIFE_ACTIONS = {"buy_decoration", "place_decoration", "recall_decoration", "recall_decorations", "claim_flowers", "exchange_ingots", "exchange_coins"}


def ensure_life(state):
    if "decorations" not in state:
        state["decorations"] = {**copy.deepcopy(LIFE_RULES["starter"]), "version": 1, "nextId": 2, "revision": 0}
    state.setdefault("peach", {"received": 0, "claimed": []})
    state.setdefault("ingots", 0)
    return state["decorations"]


def point(x, y):
    grid = LIFE_RULES["grid"]
    return grid["originX"] + (x - y) / grid["scaleX"], grid["originY"] + (x + y) / grid["scaleY"]


def cells(item, x, y, rotation):
    width, depth = item["width"], item["depth"]
    if rotation % 2:
        width, depth = depth, width
    return {(x + i, y + j) for i in range(width) for j in range(depth)}


def cross(a, b, c):
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])


def on_segment(a, b, p):
    return (abs(cross(a, b, p)) < 1e-7 and min(a[0], b[0])-1e-7 <= p[0] <= max(a[0], b[0])+1e-7
            and min(a[1], b[1])-1e-7 <= p[1] <= max(a[1], b[1])+1e-7)


def intersects(a, b, c, d):
    return (cross(a, b, c)*cross(a, b, d) < 0 and cross(c, d, a)*cross(c, d, b) < 0
            or on_segment(a, b, c) or on_segment(a, b, d) or on_segment(c, d, a) or on_segment(c, d, b))


def point_in_polygon(p, polygon):
    inside = False
    for i, a in enumerate(polygon):
        b = polygon[i-1]
        if on_segment(a, b, p):
            return True
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]:
            inside = not inside
    return inside


def edges_intersect(a, b):
    return any(intersects(p, a[(i+1) % len(a)], q, b[(j+1) % len(b)]) for i, p in enumerate(a) for j, q in enumerate(b))


def overlaps(a, b):
    return edges_intersect(a, b) or any(point_in_polygon(p, b) for p in a) or any(point_in_polygon(p, a) for p in b)


@lru_cache(maxsize=4096, typed=True)
def free_cell(x, y):
    grid, terrain = LIFE_RULES["grid"], LIFE_RULES["terrain"]
    if not (type(x) is int and type(y) is int and grid["min"] <= x < grid["size"] and grid["min"] <= y < grid["size"]):
        return False
    px, py = point(x, y)
    px, py = px*terrain["width"], py*terrain["height"]
    dx, dy = terrain["width"]/grid["scaleX"], terrain["height"]/grid["scaleY"]
    diamond = [(px-dx, py), (px, py-dy), (px+dx, py), (px, py+dy)]
    return (any(all(point_in_polygon(p, poly) for p in diamond) and not edges_intersect(diamond, poly) for poly in terrain["buildable"])
            and not any(overlaps(diamond, poly) for poly in [*[o["polygon"] for o in terrain["obstacles"]], *terrain["fields"]]))


def order_ingot_reward(offer):
    return next(r["ingots"] for r in reversed(LIFE_RULES["currency"]["orderRewards"]) if offer["xp"] >= r["minimumXP"])


def placement_valid(layout, item, x, y, rotation, instance=None):
    if type(x) is not int or type(y) is not int or type(rotation) is not int or rotation not in range(4):
        return False
    occupied = cells(item, x, y, rotation)
    if not all(free_cell(cx, cy) for cx, cy in occupied):
        return False
    for other in layout["placed"]:
        if other["id"] != instance and occupied & cells(DECORATIONS[other["item"]], other["x"], other["y"], other["rotation"]):
            return False
    return True


def apply_life(state, action):
    layout = ensure_life(state)
    kind = action["type"]

    def require(ok, message):
        if not ok:
            raise ValueError(message)

    def add(bag, key, amount):
        bag[key] = bag.get(key, 0) + amount

    require(action.get("count", 1) == 1 or kind in {"buy_decoration", "exchange_ingots", "exchange_coins"}, "本次请选择一件装饰。")
    if kind in {"exchange_ingots", "exchange_coins"}:
        quantity = action.get("count", 1)
        reverse = kind == "exchange_coins"
        require(action.get("currency") == ("coins" if reverse else "ingots"), "请更新客户端后选择兑换方向。")
        require(type(quantity) is int and 1 <= quantity <= 9007199254740991, "请输入大于0的整数。")
        cost = quantity * LIFE_RULES["currency"]["exchangeCoins"]
        if reverse:
            require(state["ingots"] >= quantity, "元宝不足，1元宝可兑换20铜钱。")
            require(state["coins"]+cost <= 9007199254740991, "铜钱数量已达上限。")
            state["ingots"] -= quantity
            state["coins"] += cost
            return f"已用{quantity}元宝兑换{cost}铜钱"
        require(state["coins"] >= cost, "铜钱不足，20铜钱可兑换1元宝。")
        require(state["ingots"]+quantity <= 9007199254740991, "元宝数量已达上限。")
        state["coins"] -= cost
        state["ingots"] += quantity
        return f"已用{cost}铜钱兑换{quantity}元宝"
    if kind == "claim_flowers":
        reward = next((r for r in LIFE_RULES["rewards"] if r["flowers"] == action.get("threshold")), None)
        require(reward, "奖励档位不存在。")
        require(state["peach"]["received"] >= reward["flowers"], "收到的桃花尚未达到这一档。")
        require(reward["flowers"] not in state["peach"]["claimed"], "这一档奖励已经领取。")
        state["coins"] += reward["coins"]
        for key, amount in reward["tools"].items():
            add(state["tools"], key, amount)
        for key, amount in reward["decorations"].items():
            add(layout["bag"], key, amount)
        state["peach"]["claimed"].append(reward["flowers"])
        layout["revision"] += 1
        return "已领取" + str(reward["flowers"]) + "朵桃花奖励，装饰已放入编辑包"

    require(type(action.get("layoutRevision")) is int and action["layoutRevision"] == layout["revision"], "布置已变化，请刷新后重新选择。")
    item = DECORATIONS.get(action.get("item"))
    if kind == "buy_decoration":
        require(action.get("currency") == "ingots", "装饰已改用元宝购买，请更新客户端。")
        require(item and item["price"] is not None, "这件装饰通过桃花奖励获得。")
        quantity = action.get("count", 1)
        require(type(quantity) is int and 1 <= quantity <= 30, "请选择1至30件。")
        placed = sum(p["item"] == item["id"] for p in layout["placed"])
        require(placed < item["limit"], "这件装饰已到放置上限。")
        require(layout["bag"].get(item["id"], 0) + placed + quantity <= 99, "编辑包中这件装饰已足够。")
        require(state["ingots"] >= quantity * item["price"], "元宝不足，可用20铜钱兑换1元宝，或完成药堂订单。")
        state["ingots"] -= quantity * item["price"]
        add(layout["bag"], item["id"], quantity)
        notice = "已购入" + str(quantity) + "件" + item["name"]
    elif kind == "place_decoration":
        require(item, "装饰不存在。")
        instance = next((p for p in layout["placed"] if p["id"] == action.get("instance")), None)
        require(not action.get("instance") or instance and instance["item"] == item["id"], "这件装饰已变化，请重新选择。")
        require(instance or layout["bag"].get(item["id"], 0) > 0, "编辑包里没有这件装饰。")
        require(instance or len(layout["placed"]) < LIFE_RULES["grid"]["maxPlaced"], "药园装饰已达总上限。")
        require(instance or sum(p["item"] == item["id"] for p in layout["placed"]) < item["limit"], "这件装饰已到放置上限。")
        x, y, rotation = action.get("x"), action.get("y"), action.get("rotation")
        require(placement_valid(layout, item, x, y, rotation, action.get("instance")), "此处不能放置，请避开药田、建筑和其他装饰。")
        if instance:
            instance.update(x=x, y=y, rotation=rotation)
        else:
            add(layout["bag"], item["id"], -1)
            layout["placed"].append({"id": "decor-" + str(layout["nextId"]), "item": item["id"], "x": x, "y": y, "rotation": rotation})
            layout["nextId"] += 1
        notice = "已放置" + item["name"]
    elif kind in {"recall_decoration", "recall_decorations"}:
        recalled = [p for p in layout["placed"] if kind == "recall_decorations" or p["id"] == action.get("instance")]
        require(recalled, "没有可收回的装饰。")
        for placed in recalled:
            add(layout["bag"], placed["item"], 1)
        layout["placed"] = [p for p in layout["placed"] if p not in recalled]
        notice = "已收回" + str(len(recalled)) + "件装饰至编辑包"
    else:
        raise ValueError("装饰操作不存在。")
    layout["revision"] += 1
    return notice
