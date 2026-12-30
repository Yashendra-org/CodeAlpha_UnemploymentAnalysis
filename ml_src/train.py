"""Train and persist a baseline RandomForest model using hyperparameters from config.yaml."""

from __future__ import annotations

import argparse
from pathlib import Path

import joblib
import pandas as pd
import yaml
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

from features import build_features


def train(config_path: Path) -> None:
    cfg = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    data_path = Path(cfg["paths"]["processed_data_path"])
    artifact_path = Path(cfg["paths"]["model_artifact_path"])

    if not data_path.exists():
        raise SystemExit(
            f"Processed dataset not found at {data_path}. Run `python main.py data/raw/*.csv` first."
        )

    df = build_features(pd.read_csv(data_path))
    feature_cols = ["region", "area", "year", "month_num", "is_post_lockdown"]
    X = df[feature_cols]
    y = df["rate"]

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=cfg["model"]["test_size"],
        random_state=cfg["model"]["random_state"],
    )

    preprocessor = ColumnTransformer(
        transformers=[
            ("cat", OneHotEncoder(handle_unknown="ignore"), ["region", "area"]),
            ("num", "passthrough", ["year", "month_num", "is_post_lockdown"]),
        ]
    )
    pipeline = Pipeline(
        steps=[
            ("prep", preprocessor),
            (
                "model",
                RandomForestRegressor(
                    n_estimators=cfg["model"]["n_estimators"],
                    max_depth=cfg["model"]["max_depth"],
                    random_state=cfg["model"]["random_state"],
                    n_jobs=-1,
                ),
            ),
        ]
    )
    pipeline.fit(X_train, y_train)
    preds = pipeline.predict(X_test)
    mae = mean_absolute_error(y_test, preds)
    r2 = r2_score(y_test, preds)

    artifact_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipeline, artifact_path)
    print(f"Saved model artifact to {artifact_path}")
    print(f"Test MAE: {mae:.3f} pp | Test R^2: {r2:.3f}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", type=Path, default=Path("config.yaml"))
    args = parser.parse_args()
    train(args.config)
