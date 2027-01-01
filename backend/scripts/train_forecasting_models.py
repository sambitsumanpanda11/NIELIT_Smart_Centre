
import json
from pathlib import Path

import numpy as np
import pandas as pd

from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler


# ============================================================
# 1. FILE PATHS
# ============================================================

BACKEND_DIR = Path(__file__).resolve().parent.parent

DATASET_FILE = BACKEND_DIR / "forecasting_dataset.csv"
RESULTS_FILE = BACKEND_DIR / "model_evaluation_results.csv"
PREDICTIONS_FILE = BACKEND_DIR / "model_test_predictions.csv"
SUMMARY_FILE = BACKEND_DIR / "model_evaluation_summary.json"


# ============================================================
# 2. FEATURE CONFIGURATION
# ============================================================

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

TARGET = "utilisation_percentage"


# ============================================================
# 3. CALCULATE MODEL PERFORMANCE
# ============================================================

def calculate_metrics(actual, predicted):
    """Calculate MAE and RMSE."""

    if len(actual) == 0:
        return {
            "samples": 0,
            "mae": None,
            "rmse": None
        }

    mae = mean_absolute_error(actual, predicted)

    rmse = np.sqrt(
        mean_squared_error(actual, predicted)
    )

    return {
        "samples": int(len(actual)),
        "mae": round(float(mae), 2),
        "rmse": round(float(rmse), 2)
    }


# ============================================================
# 4. BUILD MACHINE LEARNING PIPELINE
# ============================================================

def build_model(regressor, scale_numeric=False):
    """Create preprocessing and ML pipeline."""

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
                OneHotEncoder(handle_unknown="ignore"),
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
# 5. MAIN TRAINING FUNCTION
# ============================================================

def main():

    print("\nLOADING FORECASTING DATASET")
    print("---------------------------")

    # Check dataset
    if not DATASET_FILE.exists():
        raise FileNotFoundError(
            f"Dataset not found: {DATASET_FILE}"
        )

    # Load CSV
    df = pd.read_csv(DATASET_FILE)

    # Validate original CSV columns
    required_columns = [
        "room_id",
        "day_of_week",
        "day_of_month",
        "month",
        "day_of_year",
        "available_hours",
        "utilisation_percentage",
        "data_source",
        "utilisation_date"
    ]

    missing_columns = [
        column
        for column in required_columns
        if column not in df.columns
    ]

    if missing_columns:
        raise ValueError(
            f"Missing columns in forecasting dataset: "
            f"{missing_columns}"
        )

    # Convert date column
    df["utilisation_date"] = pd.to_datetime(
        df["utilisation_date"],
        errors="coerce"
    )

    # Remove invalid dates
    df = df.dropna(
        subset=["utilisation_date"]
    ).copy()

    if df.empty:
        raise ValueError(
            "No valid dates found in forecasting dataset."
        )

    # Generate trend_days feature
    reference_date = df["utilisation_date"].min()

    df["trend_days"] = (
        df["utilisation_date"] - reference_date
    ).dt.days

    print("Trend feature generated successfully.")
    print("Reference date:", reference_date.date())

    # Validate final feature columns
    final_required_columns = (
        CATEGORICAL_FEATURES
        + NUMERIC_FEATURES
        + [
            TARGET,
            "data_source",
            "utilisation_date"
        ]
    )

    df = df.dropna(
        subset=final_required_columns
    ).copy()

    if df.empty:
        raise ValueError(
            "No valid records available for model training."
        )

    # Validate source labels
    valid_sources = {"actual", "synthetic"}

    if not set(df["data_source"].unique()).issubset(
        valid_sources
    ):
        raise ValueError(
            "Unexpected data_source value found."
        )

    if df["data_source"].nunique() < 2:
        raise ValueError(
            "Both actual and synthetic records are expected."
        )

    # Validate numeric values
    numeric_columns = (
        NUMERIC_FEATURES + [TARGET]
    )

    for column in numeric_columns:
        df[column] = pd.to_numeric(
            df[column],
            errors="coerce"
        )

    df = df.dropna(
        subset=numeric_columns
    ).copy()

    if df.empty:
        raise ValueError(
            "No valid numeric training records found."
        )

    # Validate target range
    if not df[TARGET].between(0, 100).all():
        raise ValueError(
            "Utilisation percentage must be between 0 and 100."
        )

    # Validate weekday-only dataset
    if not df["utilisation_date"].dt.dayofweek.lt(5).all():
        raise ValueError(
            "Weekend records found. Remove weekend records first."
        )

    # ========================================================
    # 6. DATASET SUMMARY
    # ========================================================

    unique_dates = sorted(
        df["utilisation_date"].unique()
    )

    if len(unique_dates) < 10:
        raise ValueError(
            "At least 10 distinct dates are required."
        )

    print("\nDATASET SUMMARY")
    print("----------------")

    print("Total records:", len(df))
    print("Distinct dates:", len(unique_dates))
    print("Rooms:", df["room_id"].nunique())

    print(
        "Actual records:",
        int((df["data_source"] == "actual").sum())
    )

    print(
        "Synthetic records:",
        int((df["data_source"] == "synthetic").sum())
    )

    print(
        "Date range:",
        df["utilisation_date"].min().date(),
        "to",
        df["utilisation_date"].max().date()
    )

    # ========================================================
    # 7. CHRONOLOGICAL TRAIN-TEST SPLIT
    # ========================================================

    split_index = int(
        len(unique_dates) * 0.80
    )

    split_index = max(
        1,
        min(split_index, len(unique_dates) - 1)
    )

    test_start_date = unique_dates[split_index]

    train_df = df[
        df["utilisation_date"] < test_start_date
    ].copy()

    test_df = df[
        df["utilisation_date"] >= test_start_date
    ].copy()

    if train_df.empty or test_df.empty:
        raise ValueError(
            "Training or testing dataset is empty."
        )

    feature_columns = (
        CATEGORICAL_FEATURES + NUMERIC_FEATURES
    )

    X_train = train_df[feature_columns]
    y_train = train_df[TARGET]

    X_test = test_df[feature_columns]
    y_test = test_df[TARGET]

    print("\nTRAINING AND TESTING SPLIT")
    print("--------------------------")

    print("Training records:", len(train_df))
    print("Testing records:", len(test_df))
    print(
        "Test period starts:",
        pd.Timestamp(test_start_date).date()
    )

    # ========================================================
    # 8. DEFINE MACHINE LEARNING MODELS
    # ========================================================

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

    all_results = []
    all_predictions = []
    trained_models = {}

    # ========================================================
    # 9. TRAIN AND EVALUATE MODELS
    # ========================================================

    for model_name, model in models.items():

        print("\nTRAINING:", model_name)
        print("--------------------------")

        # Train model
        model.fit(
            X_train,
            y_train
        )

        # Predict test values
        predictions = np.clip(
            model.predict(X_test),
            0,
            100
        )

        trained_models[model_name] = model

        # Store predictions
        test_results = test_df[
            [
                "room_id",
                "utilisation_date",
                "data_source",
                TARGET
            ]
        ].copy()

        test_results["predicted_utilisation"] = predictions

        test_results["absolute_error"] = abs(
            test_results[TARGET]
            - test_results["predicted_utilisation"]
        )

        all_predictions.append(
            test_results.assign(
                model=model_name
            )
        )

        # Combined metrics
        combined_metrics = calculate_metrics(
            y_test,
            predictions
        )

        all_results.append({
            "model": model_name,
            "evaluation_group": "Combined",
            **combined_metrics
        })

        # Actual and synthetic metrics separately
        for source in ["actual", "synthetic"]:

            source_mask = (
                test_df["data_source"].values == source
            )

            source_actual = y_test.values[source_mask]

            source_predicted = predictions[source_mask]

            source_metrics = calculate_metrics(
                source_actual,
                source_predicted
            )

            all_results.append({
                "model": model_name,
                "evaluation_group": source.capitalize(),
                **source_metrics
            })

        print(
            "Combined MAE:",
            combined_metrics["mae"]
        )

        print(
            "Combined RMSE:",
            combined_metrics["rmse"]
        )

    # ========================================================
    # 10. SELECT BEST MODEL
    # ========================================================

    combined_results = [
        result
        for result in all_results
        if result["evaluation_group"] == "Combined"
    ]

    best_result = min(
        combined_results,
        key=lambda result: result["rmse"]
    )

    best_model_name = best_result["model"]

    print("\nBEST MODEL SELECTED")
    print("-------------------")
    print(best_model_name)

    # Retrain selected model on all available data
    best_model = trained_models[best_model_name]

    X_all = df[feature_columns]
    y_all = df[TARGET]

    best_model.fit(
        X_all,
        y_all
    )

    # ========================================================
    # 11. SAVE EVALUATION RESULTS
    # ========================================================

    results_df = pd.DataFrame(
        all_results
    )

    results_df.to_csv(
        RESULTS_FILE,
        index=False
    )

    # Save predictions
    predictions_df = pd.concat(
        all_predictions,
        ignore_index=True
    )

    predictions_df.to_csv(
        PREDICTIONS_FILE,
        index=False
    )

    # ========================================================
    # 12. SAVE SUMMARY
    # ========================================================

    summary = {

        "status": "experimental",

        "total_records": int(len(df)),

        "training_records": int(len(train_df)),

        "testing_records": int(len(test_df)),

        "distinct_dates": int(len(unique_dates)),

        "rooms": int(df["room_id"].nunique()),

        "actual_records": int(
            (df["data_source"] == "actual").sum()
        ),

        "synthetic_records": int(
            (df["data_source"] == "synthetic").sum()
        ),

        "test_start_date": str(
            pd.Timestamp(test_start_date).date()
        ),

        "selected_model": best_model_name,

        "selection_metric": "Combined test RMSE",

        "warning": (
            "Experimental evaluation using mixed actual "
            "and synthetic data. Actual test observations "
            "are limited and do not establish real-world "
            "forecasting accuracy."
        )
    }

    with open(
        SUMMARY_FILE,
        "w",
        encoding="utf-8"
    ) as file:

        json.dump(
            summary,
            file,
            indent=4
        )

    # ========================================================
    # 13. FINAL OUTPUT
    # ========================================================

    print("\nMODEL EVALUATION COMPLETE")
    print("==========================")

    print("\nMODEL PERFORMANCE RESULTS")

    print(
        results_df.to_string(index=False)
    )

    print("\nSELECTED MODEL:")
    print(best_model_name)

    print("\nGENERATED FILES:")

    print("1.", RESULTS_FILE)
    print("2.", PREDICTIONS_FILE)
    print("3.", SUMMARY_FILE)

    print("\nIMPORTANT WARNING:")
    print(summary["warning"])


# ============================================================
# 14. EXECUTION
# ============================================================

if __name__ == "__main__":
    main()
