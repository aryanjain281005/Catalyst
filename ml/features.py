"""The five features the live model uses, and how the training data maps onto them.

Only facts known when a lead arrives are allowed. Anything that happens later
(opens, replies, staff notes) belongs to the Engagement score in the web app.
"""

from __future__ import annotations

import numpy as np

SOURCES = ["search", "direct", "chat", "referral", "social", "other"]

# Where the app's lead sources land in the vocabulary shared with the dataset.
APP_SOURCES = {
    "google": "search",
    "website": "direct",
    "whatsapp": "chat",
    "referral": "referral",
    "instagram": "social",
    "import": "other",
}

# Where the dataset's "Lead Source" values land. Anything unlisted becomes "other".
DATASET_SOURCES = {
    "google": "search",
    "organic search": "search",
    "bing": "search",
    "pay per click ads": "search",
    "direct traffic": "direct",
    "olark chat": "chat",
    "live chat": "chat",
    "reference": "referral",
    "facebook": "social",
    "social media": "social",
    "youtubechannel": "social",
}

# Upper limits near the 99th percentile of the training data, so one extreme
# visitor cannot push the model outside the range it has seen.
CAPS = {"visits": 17, "time_on_site": 1840, "pages_per_visit": 9}
NUMERIC = list(CAPS)
COLUMNS = NUMERIC + ["do_not_email"] + [f"source={s}" for s in SOURCES]

# The four numbers and flags explain themselves; the source columns explain together.
GROUPS = {name: [COLUMNS.index(name)] for name in NUMERIC + ["do_not_email"]}
GROUPS["source"] = [COLUMNS.index(f"source={s}") for s in SOURCES]


def to_matrix(rows: list[dict]) -> np.ndarray:
    """Rows use shared source names. Missing numbers become NaN, which the model accepts."""
    x = np.zeros((len(rows), len(COLUMNS)), dtype=np.float32)
    for i, row in enumerate(rows):
        for j, name in enumerate(NUMERIC):
            value = row.get(name)
            x[i, j] = np.nan if value is None or value != value else min(float(value), CAPS[name])
        x[i, COLUMNS.index("do_not_email")] = float(bool(row["do_not_email"]))
        x[i, COLUMNS.index(f"source={row['source']}")] = 1.0
    return x
