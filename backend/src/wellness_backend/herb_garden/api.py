"""Game-only API mounting, using the host application's existing authentication."""

import hashlib
import hmac
import os
import json
from pathlib import Path
from typing import Any, Literal
from uuid import UUID

from dotenv import dotenv_values
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .store import GameError, GameStore


class Action(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    type: Literal[
        "plant",
        "plant_all",
        "harvest",
        "harvest_all",
        "buy",
        "buy_tool",
        "use_tool",
        "reserve",
        "unreserve",
        "sell",
        "produce",
        "start_area",
        "buy_material",
        "buy_supply",
        "upgrade_pharmacy",
        "cancel_job",
        "collect",
        "collect_all",
        "order",
        "refresh_orders",
        "select_badge",
        "fulfill_order",
        "deliver_friend_order",
        "upgrade",
        "public",
        "steal",
        "buy_decoration", "place_decoration", "recall_decoration", "recall_decorations",
        "give_flower", "claim_flowers", "exchange_ingots", "exchange_coins",
    ]
    item: str | None = Field(default=None, max_length=40)
    currency: Literal["ingots", "coins"] | None = None
    count: int = Field(default=1, ge=1, le=9007199254740991)
    plot: int | None = Field(default=None, ge=0, le=11)
    area: int | None = Field(default=None, ge=0, le=11)
    slot: int | None = Field(default=None, ge=0, le=2)
    order: int | None = Field(default=None, ge=0, le=5)
    offerId: str | None = Field(default=None, max_length=80)
    generation: int | None = Field(default=None, ge=0, le=9007199254740991)
    job: str | None = Field(default=None, max_length=80)
    enabled: bool | None = None
    target: str | None = Field(default=None, max_length=80)
    cropId: str | None = Field(default=None, max_length=80)
    instance: str | None = Field(default=None, max_length=80)
    x: int | None = Field(default=None, ge=-16, le=47)
    y: int | None = Field(default=None, ge=-16, le=47)
    rotation: int | None = Field(default=None, ge=0, le=3)
    layoutRevision: int | None = Field(default=None, ge=0, le=9007199254740991)
    threshold: int | None = Field(default=None, ge=1, le=30)

    @model_validator(mode="after")
    def batch_limit(self):
        if self.type not in {"buy", "buy_tool", "buy_material", "buy_supply", "start_area", "exchange_ingots", "exchange_coins"} and self.count > 30:
            raise ValueError("请选择1至30份。")
        if self.type in {"exchange_ingots", "exchange_coins"} and self.currency != ("coins" if self.type == "exchange_coins" else "ingots"):
            raise ValueError("请选择对应的货币兑换方向。")
        return self


class Command(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    action: Action
    processingRevision: Literal[1, 2] | None = None
    economyRevision: Literal[1, 2] | None = None


class GuideAcknowledgement(BaseModel):
    model_config = ConfigDict(extra="forbid")


class GardenArrival(BaseModel):
    model_config = ConfigDict(extra="forbid")
    collected: list[str] = Field(default_factory=list, max_length=42)
    visitId: UUID
    acknowledgedNotices: list[UUID] = Field(default_factory=list, max_length=64)
    departureVisitId: UUID | None = None


class ArrivalAcknowledgement(BaseModel):
    model_config = ConfigDict(extra="forbid")
    noticeId: UUID


class GardenDeparture(BaseModel):
    model_config = ConfigDict(extra="forbid")
    visitId: UUID


def install(app, authenticate, settings, *, store=None, ad_config=None):
    store = store or GameStore(
        Path(settings.project_root) / "data/herb_garden.sqlite3",
        account_path=Path(settings.project_root) / "data/auth.sqlite3",
    )
    values = {
        **dotenv_values(Path(settings.project_root) / "herb-garden.env"),
        **os.environ,
    }
    ad_config = ad_config or {
        "adpid": values.get("WELLNESS_GARDEN_ADPID", ""),
        "secret": values.get("WELLNESS_GARDEN_AD_SECRET", ""),
        "platforms": [
            x.strip()
            for x in values.get("WELLNESS_GARDEN_AD_PLATFORMS", "").split(",")
            if x.strip()
        ],
    }
    router = APIRouter(prefix="/api/v1/herb-garden", tags=["herb-garden"])

    def envelope(owner):
        result = store.state(owner)
        result["adConfig"] = {
            "enabled": bool(
                ad_config.get("adpid")
                and ad_config.get("secret")
                and ad_config.get("platforms")
            ),
            "adpid": ad_config.get("adpid", ""),
            "platforms": ad_config.get("platforms", []),
        }
        return result

    authenticated = Depends(authenticate)

    @router.get("/art/{filename}")
    def building_art(filename: str):
        files = json.loads(Path(__file__).with_name("building-art.json").read_text())
        relative = files.get(filename)
        if not relative:
            raise HTTPException(404, detail="Artwork not found.")
        return FileResponse(Path(__file__).parent / relative, media_type="image/png",
                            headers={"Cache-Control": "public,max-age=31536000,immutable"})

    @router.get("/rules")
    def rules():
        # Public game geometry contains no account or saved-game data.
        return store.land

    @router.get("/shop-rules")
    def shop_rules():
        return store.shop_rules

    @router.get("/life-rules")
    def life_rules():
        return store.life_rules

    @router.get("/growth-rules")
    def growth_rules():
        from .growth import GROWTH_RULES
        return GROWTH_RULES

    @router.get("/peach-visitors")
    def peach_visitors(page: int = Query(default=1, ge=1, le=100000), user: dict[str, Any] = authenticated):
        return store.peach_visitors(user["id"], page)

    @router.post("/neighbors/{garden_id}/visits")
    def record_visit(garden_id: UUID, user: dict[str, Any] = authenticated):
        try:
            return store.record_visit(user["id"], str(garden_id))
        except GameError as error:
            raise HTTPException(409, detail=str(error)) from error

    @router.get("/state")
    def state(user: dict[str, Any] = authenticated):
        return envelope(user["id"])

    @router.post("/onboarding")
    def acknowledge_guide(payload: GuideAcknowledgement, user: dict[str, Any] = authenticated):
        return {"onboarding": store.mark_guide_seen(user["id"])}

    @router.post("/arrival")
    def arrive(payload: GardenArrival, user: dict[str, Any] = authenticated):
        try:
            store.arrive(user["id"], payload.collected, str(payload.visitId),
                         [str(item) for item in payload.acknowledgedNotices],
                         str(payload.departureVisitId) if payload.departureVisitId else None)
            result = envelope(user["id"])
            result.update(arrivalNotice=result["state"]["growth"]["pendingNotice"], visitId=str(payload.visitId))
            return result
        except GameError as error:
            raise HTTPException(409, detail=str(error)) from error

    @router.post("/arrival/ack")
    def acknowledge_arrival(payload: ArrivalAcknowledgement, user: dict[str, Any] = authenticated):
        return store.acknowledge_arrival(user["id"], str(payload.noticeId))

    @router.post("/departure")
    def depart(payload: GardenDeparture, user: dict[str, Any] = authenticated):
        return store.depart(user["id"], str(payload.visitId))

    @router.post("/actions")
    def action(payload: Command, user: dict[str, Any] = authenticated):
        try:
            stage_change = payload.action.type in {'buy', 'buy_supply', 'plant', 'plant_all', 'harvest', 'harvest_all', 'steal', 'upgrade', 'produce', 'start_area', 'collect', 'collect_all', 'cancel_job', 'sell', 'reserve', 'unreserve', 'order', 'fulfill_order', 'deliver_friend_order'}
            if stage_change and payload.processingRevision != 2:
                raise GameError('药园材料分类已更新，请使用3.0.31或更新版本；已有库存和加工任务会保留。')
            return store.action(
                user["id"],
                str(payload.id),
                payload.action.model_dump(exclude_none=True),
                economy_revision=payload.economyRevision,
            )
        except GameError as error:
            raise HTTPException(409, detail=str(error)) from error

    @router.get("/neighbors")
    def neighbors(user: dict[str, Any] = authenticated):
        try:
            return {"gardens": store.neighbors(user["id"]), "serverNow": store.clock()}
        except GameError as error:
            raise HTTPException(409, detail=str(error)) from error

    @router.get("/neighbors/{garden_id}")
    def visit(garden_id: UUID, user: dict[str, Any] = authenticated):
        try:
            return store.visit(user["id"], str(garden_id))
        except GameError as error:
            raise HTTPException(409, detail=str(error)) from error

    @router.post("/ad-challenges")
    def challenge(user: dict[str, Any] = authenticated):
        if not envelope(user["id"])["adConfig"]["enabled"]:
            raise HTTPException(503, detail="广告暂未开通，体力会自然恢复。")
        try:
            return {"nonce": store.ad_challenge(user["id"])}
        except GameError as error:
            raise HTTPException(409, detail=str(error)) from error

    @router.get("/ad-status/{nonce}")
    def ad_status(nonce: UUID, user: dict[str, Any] = authenticated):
        return {"rewarded": store.ad_status(user["id"], str(nonce))}

    @router.get("/ad-callback")
    def callback(
        adpid: str = Query(max_length=100),
        sign: str = Query(max_length=128),
        trans_id: str = Query(min_length=1, max_length=128),
        user_id: str = Query(min_length=1, max_length=128),
        extra: str = Query(min_length=1, max_length=128),
    ):
        # uni-ad documented SSV protocol: sha256(secret:trans_id).
        secret = ad_config.get("secret", "")
        expected = hashlib.sha256((secret + ":" + trans_id).encode()).hexdigest()
        if (
            not secret
            or adpid != ad_config.get("adpid")
            or not hmac.compare_digest(expected, sign)
        ):
            return {"isValid": False}
        return {"isValid": store.ad_reward(user_id, extra, trans_id)}

    app.include_router(router)
    return store
