-- One statement on one pooled connection. Any constraint error aborts the entire restore.
CREATE VIEW backup_restore AS SELECT NULL AS payload, NULL AS timestamp WHERE 0;
CREATE TRIGGER apply_backup INSTEAD OF INSERT ON backup_restore BEGIN
    INSERT INTO analysis_records (symbol, analyzed_at, type, result_json, stock_info_json, news_json, analysis_key, metadata_json)
    SELECT DISTINCT json_extract(row.value, '$.symbol'),
           json_extract(row.value, '$.analyzed_at'),
           json_extract(row.value, '$.type'),
           json_extract(row.value, '$.result_json'),
           json_extract(row.value, '$.stock_info_json'),
           json_extract(row.value, '$.news_json'),
           json_extract(row.value, '$.analysis_key'),
           json_extract(row.value, '$.metadata_json')
    FROM json_each(NEW.payload, '$.tables.analysis_records') AS row
    WHERE NOT EXISTS (SELECT 1 FROM analysis_records AS saved WHERE
        saved.symbol IS json_extract(row.value, '$.symbol')
        AND saved.analyzed_at IS json_extract(row.value, '$.analyzed_at')
        AND saved.type IS json_extract(row.value, '$.type')
        AND saved.result_json IS json_extract(row.value, '$.result_json')
        AND saved.stock_info_json IS json_extract(row.value, '$.stock_info_json')
        AND saved.news_json IS json_extract(row.value, '$.news_json')
        AND saved.analysis_key IS json_extract(row.value, '$.analysis_key')
        AND saved.metadata_json IS json_extract(row.value, '$.metadata_json'))
    ON CONFLICT DO NOTHING;

    INSERT INTO master_signals (master_id, symbol, signal, confidence, price_at, recorded_at, analysis_key, model_fingerprint)
    SELECT DISTINCT json_extract(row.value, '$.master_id'),
           json_extract(row.value, '$.symbol'),
           json_extract(row.value, '$.signal'),
           json_extract(row.value, '$.confidence'),
           json_extract(row.value, '$.price_at'),
           json_extract(row.value, '$.recorded_at'),
           json_extract(row.value, '$.analysis_key'),
           json_extract(row.value, '$.model_fingerprint')
    FROM json_each(NEW.payload, '$.tables.master_signals') AS row
    WHERE NOT EXISTS (SELECT 1 FROM master_signals AS saved WHERE
        saved.master_id IS json_extract(row.value, '$.master_id')
        AND saved.symbol IS json_extract(row.value, '$.symbol')
        AND saved.signal IS json_extract(row.value, '$.signal')
        AND saved.confidence IS json_extract(row.value, '$.confidence')
        AND saved.price_at IS json_extract(row.value, '$.price_at')
        AND saved.recorded_at IS json_extract(row.value, '$.recorded_at')
        AND saved.analysis_key IS json_extract(row.value, '$.analysis_key')
        AND saved.model_fingerprint IS json_extract(row.value, '$.model_fingerprint'))
    ON CONFLICT DO NOTHING;

    INSERT INTO positions (symbol, name, shares, cost_price, opened_at, note, updated_at)
    SELECT DISTINCT json_extract(row.value, '$.symbol'),
           json_extract(row.value, '$.name'),
           json_extract(row.value, '$.shares'),
           json_extract(row.value, '$.cost_price'),
           json_extract(row.value, '$.opened_at'),
           json_extract(row.value, '$.note'),
           json_extract(row.value, '$.updated_at')
    FROM json_each(NEW.payload, '$.tables.positions') AS row
    WHERE NOT EXISTS (SELECT 1 FROM positions AS saved WHERE
        saved.symbol IS json_extract(row.value, '$.symbol')
        AND saved.name IS json_extract(row.value, '$.name')
        AND saved.shares IS json_extract(row.value, '$.shares')
        AND saved.cost_price IS json_extract(row.value, '$.cost_price')
        AND saved.opened_at IS json_extract(row.value, '$.opened_at')
        AND saved.note IS json_extract(row.value, '$.note')
        AND saved.updated_at IS json_extract(row.value, '$.updated_at'))
    ON CONFLICT DO NOTHING;

    INSERT INTO workspace_records (key, value, updated_at)
    SELECT key, value, NEW.timestamp FROM json_each(NEW.payload, '$.records')
    WHERE key IN ('research', 'watchlist', 'price_alerts')
    ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at;
END;
