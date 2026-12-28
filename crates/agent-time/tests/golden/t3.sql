CREATE TABLE orchestration_v2_projection_provider_threads (provider_thread_id TEXT, payload_json TEXT);
CREATE TABLE orchestration_v2_projection_runs (provider_thread_id TEXT, requested_at TEXT, payload_json TEXT);
CREATE TABLE orchestration_v2_projection_messages (message_id TEXT, payload_json TEXT);
CREATE TABLE orchestration_v2_projection_turn_items (type TEXT, updated_at TEXT, payload_json TEXT);
INSERT INTO orchestration_v2_projection_provider_threads VALUES
    ('p1', '{"nativeThreadRef":{"nativeId":"s1"}}'),
    ('p2', '{}');
INSERT INTO orchestration_v2_projection_runs VALUES
    ('p1', '2026-12-22T10:29:59Z', '{"userMessageId":"m1"}'),
    ('p1', '2026-12-22T10:00:00Z', '{"userMessageId":"m2","startedAt":"2026-12-22T10:40:01.500Z"}'),
    ('p1', 'not a time', '{"userMessageId":"m1"}'),
    ('p2', '2026-12-22T10:50:00Z', '{"userMessageId":"m1"}'),
    ('p1', '2026-12-22T12:00:00Z', '{"userMessageId":"m3"}');
INSERT INTO orchestration_v2_projection_messages VALUES
    ('m1', '{"createdBy":"user"}'), ('m2', '{"createdBy":"agent"}'), ('m3', '{}');
INSERT INTO orchestration_v2_projection_turn_items VALUES
    ('command_execution', '2026-12-22T09:01:00Z', '{"nativeItemRef":{"nativeId":"t1"},"startedAt":"2026-12-22T09:00:07Z","completedAt":"2026-12-22T09:00:09Z"}'),
    ('command_execution', '2026-12-22T09:03:00Z', '{"nativeItemRef":{"nativeId":"t7"},"startedAt":"2026-12-22T09:01:59.5Z","completedAt":"2026-12-22T09:02:59Z"}'),
    ('command_execution', '2026-12-22T10:58:20Z', '{"nativeItemRef":{"nativeId":"t8"},"startedAt":"2026-12-22T10:51:05Z","completedAt":"2026-12-22T10:58:15.005Z"}'),
    ('command_execution', '2026-12-22T10:58:20Z', '{"nativeItemRef":{"nativeId":"unknown"},"startedAt":"2026-12-22T10:51:05Z","completedAt":"2026-12-22T10:58:15Z"}'),
    ('command_execution', '2026-12-22T10:58:20Z', '{"nativeItemRef":{"nativeId":"t9"},"startedAt":"2026-12-22T10:51:05Z"}'),
    ('command_execution', '2026-12-20T10:58:20Z', '{"nativeItemRef":{"nativeId":"t11"},"startedAt":"2026-12-22T10:51:05Z","completedAt":"2026-12-22T10:58:15Z"}'),
    ('message', '2026-12-22T10:58:20Z', '{}');
