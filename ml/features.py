"""The features the two live models use, and how the training data maps onto them.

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

# A lead from a chat or a phone call has no website data. "Unknown" is not the same
# as "spent no time", so those leads get a model that never looks at the website.
SOURCE_ONLY = [c for c in COLUMNS if c not in NUMERIC]
SOURCE_ONLY_GROUPS = {"do_not_email": [SOURCE_ONLY.index("do_not_email")], "source": [SOURCE_ONLY.index(f"source={s}") for s in SOURCES]}


def has_website_data(row: dict) -> bool:
    return all(row.get(name) is not None for name in NUMERIC)


def source_only(x: np.ndarray) -> np.ndarray:
    return x[:, [COLUMNS.index(c) for c in SOURCE_ONLY]]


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
