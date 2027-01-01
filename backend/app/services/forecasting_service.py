
from datetime import timedelta

import numpy as np
import pandas as pd

from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from sqlalchemy import text
from sqlalchemy.orm import Session


# ============================================================
# 1. CONFIGURATION
# ============================================================

MINIMUM_HISTORICAL_DATES = 10

NUMERIC_FEATURES = [
    "trend_days",
    "day_of_week",
    "day_of_month",
    "month",
    "day_of_year",
    "available_hours"
]

CATEGORICAL_FEATURES = [
    "room_id"
]

FEATURE_COLUMNS = (
    CATEGORICAL_FEATURES + NUMERIC_FEATURES
)

TARGET = "utilisation_percentage"


# ============================================================
# 2. LOAD HISTORICAL UTILISATION DATA
# ============================================================

def load_historical_data(db: Session):
    """
    Load historical room utilisation records.
    Actual and synthetic records are retained and labelled.
    """

    query = text("""
        SELECT
            room_id,
            utilisation_date,
            available_hours,
            occupied_hours,
            utilisation_percentage,
            schedule_count,
            data_source
        FROM room_utilisation_history
        ORDER BY utilisation_date, room_id
    """)

    records = db.execute(query).mappings().all()

    if not records:
        raise ValueError(
            "No records found in room_utilisation_history."
        )

    df = pd.DataFrame(records)

    # Convert date column.
    df["utilisation_date"] = pd.to_datetime(
        df["utilisation_date"],
        errors="coerce"
    )

    # Validate numeric columns.
    numeric_columns = [
        "room_id",
        "available_hours",
        "occupied_hours",
        "utilisation_percentage",
        "schedule_count"
    ]

    for column in numeric_columns:
        df[column] = pd.to_numeric(
            df[column],
            errors="coerce"
        )

    df = df.dropna(
        subset=[
            "room_id",
            "utilisation_date",
            "available_hours",
            "occupied_hours",
            "utilisation_percentage",
            "data_source"
        ]
    ).copy()

    if df.empty:
        raise ValueError(
            "No valid historical utilisation records found."
        )

    # Retain weekdays only.
    df = df[
        df["utilisation_date"].dt.dayofweek < 5
    ].copy()

    if df.empty:
        raise ValueError(
            "No weekday utilisation records are available."
        )

    # Validate data source.
    valid_sources = {"actual", "synthetic"}

    if not set(df["data_source"].unique()).issubset(
        valid_sources
    ):
        raise ValueError(
            "Invalid data_source found. "
            "Expected actual or synthetic."
        )

    # Ensure records are unique.
    if df.duplicated(
        subset=["room_id", "utilisation_date"]
    ).any():
        raise ValueError(
            "Duplicate room/date records found."
        )

    # Validate utilisation values.
    if (
        (df["available_hours"] <= 0).any()
        or (df["occupied_hours"] < 0).any()
        or (
            df["occupied_hours"] > df["available_hours"]
        ).any()
        or (
            (df["utilisation_percentage"] < 0)
            | (df["utilisation_percentage"] > 100)
        ).any()
    ):
        raise ValueError(
            "Invalid utilisation values found in history."
        )

    return df.sort_values(
        ["utilisation_date", "room_id"]
    ).reset_index(drop=True)


# ============================================================
# 3. PREPARE MODEL FEATURES
# ============================================================

def prepare_features(df, reference_date):
    """
    Generate calendar and trend features.
    """

    data = df.copy()

    data["trend_days"] = (
        data["utilisation_date"] - reference_date
    ).dt.days

    data["day_of_week"] = (
        data["utilisation_date"].dt.dayofweek
    )

    data["day_of_month"] = (
        data["utilisation_date"].dt.day
    )

    data["month"] = (
        data["utilisation_date"].dt.month
    )

    data["day_of_year"] = (
        data["utilisation_date"].dt.dayofyear
    )

    X = data[FEATURE_COLUMNS]

    y = data[TARGET]

    return X, y


# ============================================================
# 4. BUILD MACHINE LEARNING PIPELINE
# ============================================================

def build_model(regressor, scale_numeric=False):
    """
    Preprocess room_id as categorical data.
    Optionally scale numeric features for Linear Regression.
    """

    numeric_steps = []

    if scale_numeric:
        numeric_steps.append(
            ("scaler", StandardScaler())
        )

    numeric_transformer = (
        Pipeline(numeric_steps)
        if numeric_steps
        else "passthrough"
    )

    preprocessing = ColumnTransformer(
        transformers=[
            (
                "room",
                OneHotEncoder(
                    handle_unknown="ignore"
                ),
                CATEGORICAL_FEATURES
            ),
            (
                "numeric",
                numeric_transformer,
                NUMERIC_FEATURES
            )
        ]
    )

    return Pipeline([
        ("preprocessing", preprocessing),
        ("regressor", regressor)
    ])


# ============================================================
# 5. CALCULATE MODEL METRICS
# ============================================================

def calculate_metrics(actual, predicted):
    """
    Calculate MAE and RMSE.
    """

    if len(actual) == 0:
        return {
            "samples": 0,
            "mae": None,
            "rmse": None
        }

    mae = mean_absolute_error(
        actual,
        predicted
    )

    rmse = np.sqrt(
        mean_squared_error(
            actual,
            predicted
        )
    )

    return {
        "samples": int(len(actual)),
        "mae": round(float(mae), 2),
        "rmse": round(float(rmse), 2)
    }


# ============================================================
# 6. TRAIN AND EVALUATE MODELS
# ============================================================

def train_and_evaluate_models(df):
    """
    Chronological 80/20 split.
    Compare Linear Regression and Random Forest.
    Evaluate actual and synthetic records separately.
    """

    unique_dates = sorted(
        df["utilisation_date"].unique()
    )

    if len(unique_dates) < MINIMUM_HISTORICAL_DATES:
        raise ValueError(
            f"At least {MINIMUM_HISTORICAL_DATES} "
            "distinct weekday dates are required. "
            f"Currently available: {len(unique_dates)}."
        )

    reference_date = df["utilisation_date"].min()

    # Chronological split.
    split_index = int(
        len(unique_dates) * 0.80
    )

    split_index = max(
        1,
        min(split_index, len(unique_dates) - 1)
    )

    test_start_date = unique_dates[split_index]

    train_data = df[
        df["utilisation_date"] < test_start_date
    ].copy()

    test_data = df[
        df["utilisation_date"] >= test_start_date
    ].copy()

    if train_data.empty or test_data.empty:
        raise ValueError(
            "Training or testing dataset is empty."
        )

    X_train, y_train = prepare_features(
        train_data,
        reference_date
    )

    X_test, y_test = prepare_features(
        test_data,
        reference_date
    )

    # Same model settings as offline evaluation script.
    models = {
        "Linear Regression": build_model(
            LinearRegression(),
            scale_numeric=True
        ),

        "Random Forest": build_model(
            RandomForestRegressor(
                n_estimators=200,
                max_depth=5,
                min_samples_leaf=2,
                random_state=42,
                n_jobs=-1
            )
        )
    }

    evaluation_results = {}
    trained_models = {}

    for model_name, model in models.items():

        # Train using historical training data.
        model.fit(
            X_train,
            y_train
        )

        # Predict test data.
        predictions = np.clip(
            model.predict(X_test),
            0,
            100
        )

        trained_models[model_name] = model

        # Evaluate combined data.
        combined_metrics = calculate_metrics(
            y_test,
            predictions
        )

        evaluation_results[model_name] = {
            "combined": combined_metrics
        }

        # Evaluate actual and synthetic subsets.
        for source in ["actual", "synthetic"]:

            source_mask = (
                test_data["data_source"].values == source
            )

            source_actual = y_test.values[source_mask]

            source_predicted = predictions[source_mask]

            evaluation_results[model_name][source] = (
                calculate_metrics(
                    source_actual,
                    source_predicted
                )
            )

    # Select the model with the lowest combined RMSE.
    best_model_name = min(
        evaluation_results,
        key=lambda name: (
            evaluation_results[name]["combined"]["rmse"]
        )
    )

    best_model = trained_models[best_model_name]

    # Retrain selected model on all available history.
    X_all, y_all = prepare_features(
        df,
        reference_date
    )

    best_model.fit(
        X_all,
        y_all
    )

    training_summary = {
        "training_records": int(len(train_data)),
        "testing_records": int(len(test_data)),
        "test_start_date": (
            pd.Timestamp(test_start_date).strftime("%Y-%m-%d")
        ),
        "evaluation_method": "Chronological 80/20 split"
    }

    return (
        best_model,
        best_model_name,
        evaluation_results,
        reference_date,
        training_summary
    )


# ============================================================
# 7. GENERATE FUTURE WEEKDAY FORECASTS
# ============================================================

def generate_forecasts(
    df,
    model,
    reference_date,
    forecast_days=7
):
    """
    Generate forecasts for future weekdays.
    """

    last_date = df["utilisation_date"].max()

    rooms = sorted(
        df["room_id"].unique()
    )

    # Get the latest available hours for every room.
    latest_room_data = (
        df.sort_values("utilisation_date")
        .groupby("room_id")
        .tail(1)
        .set_index("room_id")
    )

    # Generate future weekdays only.
    future_dates = pd.bdate_range(
        start=last_date + timedelta(days=1),
        periods=forecast_days
    )

    forecast_records = []

    for forecast_date in future_dates:

        for room_id in rooms:

            available_hours = float(
                latest_room_data.loc[
                    room_id,
                    "available_hours"
                ]
            )

            input_data = pd.DataFrame([{

                "room_id": room_id,

                "trend_days": (
                    forecast_date - reference_date
                ).days,

                "day_of_week": forecast_date.dayofweek,

                "day_of_month": forecast_date.day,

                "month": forecast_date.month,

                "day_of_year": forecast_date.dayofyear,

                "available_hours": available_hours

            }])

            prediction = model.predict(
                input_data[FEATURE_COLUMNS]
            )[0]

            prediction = float(
                np.clip(prediction, 0, 100)
            )

            forecast_records.append({

                "room_id": int(room_id),

                "forecast_date": (
                    forecast_date.strftime("%Y-%m-%d")
                ),

                "predicted_utilisation": round(
                    prediction,
                    2
                )

            })

    return forecast_records


# ============================================================
# 8. MAIN ROOM UTILISATION FORECAST FUNCTION
# ============================================================

def get_room_utilisation_forecast(
    db: Session,
    forecast_days=7
):
    """
    Main function called by the FastAPI router.
    """

    if forecast_days < 1 or forecast_days > 30:
        raise ValueError(
            "Forecast days must be between 1 and 30."
        )

    # Load historical data.
    df = load_historical_data(db)

    # Train and evaluate models.
    (
        best_model,
        best_model_name,
        evaluation_results,
        reference_date,
        training_summary
    ) = train_and_evaluate_models(df)

    # Generate forecasts.
    forecasts = generate_forecasts(
        df=df,
        model=best_model,
        reference_date=reference_date,
        forecast_days=forecast_days
    )

    # Calculate source summary.
    source_summary = {}

    for source in ["actual", "synthetic"]:

        source_data = df[
            df["data_source"] == source
        ]

        source_summary[source] = {
            "records": int(len(source_data)),
            "distinct_dates": int(
                source_data["utilisation_date"].nunique()
            )
        }

    # Return API response.
    return {

        "status": "experimental",

        "historical_records": int(len(df)),

        "historical_dates": int(
            df["utilisation_date"].nunique()
        ),

        "rooms_count": int(
            df["room_id"].nunique()
        ),

        "historical_start_date": (
            df["utilisation_date"]
            .min()
            .strftime("%Y-%m-%d")
        ),

        "historical_end_date": (
            df["utilisation_date"]
            .max()
            .strftime("%Y-%m-%d")
        ),

        "data_source_summary": source_summary,

        "operating_days": "Monday to Friday",

        "forecast_days": forecast_days,

        "selected_model": best_model_name,

        "training_summary": training_summary,

        "model_evaluation": evaluation_results,

        "forecasts": forecasts,

        "warning": (
            "Experimental forecasts only. Historical data "
            "contains both actual and synthetic records. "
            "Evaluation results are influenced by synthetic "
            "data, and the limited actual observations do "
            "not establish real-world forecasting accuracy. "
            "Forecasts do not account for future holidays "
            "or changes in room availability."
        )
    }
