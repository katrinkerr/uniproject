# Personalized Mission API (RMG-81)

`GET /missions/personalized` returns one random mission from the existing
24-mission catalog that matches the signed-in user's questionnaire preferences.

## Authorization

`Authorization: Bearer <access_token>` is required.

## Saving preferences first

Use `PUT /users/me/questionnaire` with JSON:

```json
{
  "answers": {
    "categories": ["sport", "education"],
    "difficulty": "easy"
  }
}
```

Supported categories: `sport`, `good_deeds`, `mental_health`, `education`,
`household`, `creativity`.

Supported difficulties: `easy`, `medium`, `hard`.

`categories` and `difficulty` are optional individually, but **at least one**
must be present. `categories`, when present, must be a non-empty array of valid
category IDs. Additional questionnaire answers are stored but not yet used by
the selection algorithm.

## Successful response

`200 OK`: the same mission object as `GET /missions/random` (`id`, `title`,
`description`, `category`, `difficulty`, `xp`). The mission satisfies all
provided preference filters and is randomly selected from the matches.

This endpoint **does not start a mission or award XP**. To start the selected
mission, send its catalog `id` to `POST /users/me/missions`.

## Errors

| HTTP status | Meaning |
|---|---|
| `401` | Missing, invalid, or expired Bearer token |
| `404` | No saved questionnaire or no matching missions |
| `422` | Questionnaire lacks applicable preferences or has invalid filters |

The original `GET /missions/random` remains available and unchanged.
