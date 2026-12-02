"""REST endpoints for decoupled ERP (SAP/LIMS) and SCADA (OPC-UA BMS) adapters."""

from fastapi import APIRouter
from pydantic import BaseModel

from app.connectors import erp_adapter, scada_adapter

router = APIRouter(prefix="/connectors", tags=["connectors"])


class ScadaOverrideRequest(BaseModel):
    suite_id: str = "SUITE-04"
    diff_pressure_pa: float
    batch_id: str = "B-409"


@router.get("/erp/lots")
async def get_erp_lots() -> dict:
    lots = await erp_adapter.list_lots()
    return {"source": "SAP_LIMS_ODATA_ADAPTER", "lots": lots}


@router.get("/scada/suite/{suite_id}")
async def get_scada_suite(suite_id: str) -> dict:
    return await scada_adapter.get_suite_telemetry(suite_id)


@router.post("/scada/override")
async def override_scada_pressure(body: ScadaOverrideRequest) -> dict:
    return await scada_adapter.set_suite_pressure_override(
        suite_id=body.suite_id,
        diff_pressure_pa=body.diff_pressure_pa,
        batch_id=body.batch_id,
        broadcast=True,
    )
