from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.services.forecasting_service import (
    get_room_utilisation_forecast
)

router = APIRouter(
    prefix="/forecast",
    tags=["Predictive Analytics"]
)


@router.get("/room-utilisation")
def forecast_room_utilisation(
    forecast_days: int = Query(
        default=7,
        ge=1,
        le=30,
        description="Number of future days to forecast"
    ),
    db: Session = Depends(get_db)
):

    try:
        result = get_room_utilisation_forecast(
            db=db,
            forecast_days=forecast_days
        )

        return result

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Forecasting failed: {str(error)}"
        )
