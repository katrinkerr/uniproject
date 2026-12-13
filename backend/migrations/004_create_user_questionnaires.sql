-- RMG-80: one questionnaire per registered user.
CREATE TABLE user_questionnaires (
    user_id INTEGER PRIMARY KEY NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
    answers_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
