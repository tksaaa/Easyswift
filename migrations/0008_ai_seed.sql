-- Agent reference data. Prices were read on 24 December 2026 from the pages in price_source; no provider is connected and no budget exists until the owner sets them.
--> statement-breakpoint
CREATE TRIGGER ai_approval_events_no_update BEFORE UPDATE ON ai_approval_events BEGIN SELECT RAISE(ABORT, 'append_only:ai_approval_events'); END;
--> statement-breakpoint
CREATE TRIGGER ai_approval_events_no_delete BEFORE DELETE ON ai_approval_events BEGIN SELECT RAISE(ABORT, 'append_only:ai_approval_events'); END;
--> statement-breakpoint
CREATE TRIGGER ai_events_no_update BEFORE UPDATE ON ai_events BEGIN SELECT RAISE(ABORT, 'append_only:ai_events'); END;
--> statement-breakpoint
CREATE TRIGGER ai_events_no_delete BEFORE DELETE ON ai_events BEGIN SELECT RAISE(ABORT, 'append_only:ai_events'); END;
--> statement-breakpoint
CREATE TRIGGER ai_memory_revisions_no_update BEFORE UPDATE ON ai_memory_revisions BEGIN SELECT RAISE(ABORT, 'append_only:ai_memory_revisions'); END;
--> statement-breakpoint
CREATE TRIGGER ai_memory_revisions_no_delete BEFORE DELETE ON ai_memory_revisions BEGIN SELECT RAISE(ABORT, 'append_only:ai_memory_revisions'); END;
--> statement-breakpoint
-- A settled or released cost record is final.
CREATE TRIGGER ai_usage_final BEFORE UPDATE ON ai_usage WHEN OLD.status IN ('settled','released') BEGIN SELECT RAISE(ABORT, 'append_only:ai_usage'); END;
--> statement-breakpoint
CREATE TRIGGER ai_approval_payload_fixed BEFORE UPDATE OF payload,payload_hash,action,requested_by ON ai_approvals BEGIN SELECT RAISE(ABORT, 'append_only:ai_approvals'); END;
--> statement-breakpoint
INSERT INTO ai_memory_categories (id) VALUES ('identity'),('hours'),('coverage'),('area_rule'),('duration'),('services'),('pricing'),('subscriptions'),('vat'),('fleet'),('brand'),('marketing'),('owner_preferences'),('policies'),('decisions'),('summaries');
--> statement-breakpoint
INSERT INTO ai_models (id,provider,model,label,kind,caps,price,price_source,price_checked_on,tier) VALUES
('openai:gpt-6.3-astra','openai','gpt-6.3-astra','GPT-6.3 Astra','text','{"tools":1,"vision":1,"stream":1}','{"in":8,"cached":0.4,"out":40}','https://developers.openai.com/api/docs/pricing','2026-12-24','quality'),
('openai:gpt-6.2-sol','openai','gpt-6.2-sol','GPT-6.2 Sol','text','{"tools":1,"vision":1,"stream":1}','{"in":2,"cached":0.1,"out":10}','https://developers.openai.com/api/docs/pricing','2026-12-24','quality'),
('openai:gpt-6.1-terra','openai','gpt-6.1-terra','GPT-6.1 Terra','text','{"tools":1,"vision":1,"stream":1}','{"in":1,"cached":0.05,"out":5}','https://developers.openai.com/api/docs/pricing','2026-12-24','balanced'),
('openai:gpt-6-luna','openai','gpt-6-luna','GPT-6 Luna','text','{"tools":1,"vision":1,"stream":1}','{"in":0.1,"cached":0.01,"out":0.5}','https://developers.openai.com/api/docs/pricing','2026-12-24','economy'),
('anthropic:claude-opus-5-5','anthropic','claude-opus-5-5','Claude Opus 5.5','text','{"tools":1,"vision":1,"stream":1}','{"in":4,"cached":0.2,"out":20}','https://platform.claude.com/docs/en/about-claude/pricing','2026-12-24','quality'),
('anthropic:claude-opus-5-6','anthropic','claude-opus-5-6','Claude Opus 5.6','text','{"tools":1,"vision":1,"stream":1}','{"in":4,"cached":0.4,"out":20}','https://platform.claude.com/docs/en/about-claude/pricing','2026-12-24','quality'),
('anthropic:claude-fable-5-2','anthropic','claude-fable-5-2','Claude Fable 5.2','text','{"tools":1,"vision":1,"stream":1}','{"in":8,"cached":0.2,"out":40}','https://platform.claude.com/docs/en/about-claude/pricing','2026-12-24','quality'),
('anthropic:claude-sonnet-5-5','anthropic','claude-sonnet-5-5','Claude Sonnet 5.5','text','{"tools":1,"vision":1,"stream":1}','{"in":2,"cached":0.1,"out":10}','https://platform.claude.com/docs/en/about-claude/pricing','2026-12-24','balanced'),
('anthropic:claude-haiku-5-5','anthropic','claude-haiku-5-5','Claude Haiku 5.5','text','{"tools":1,"vision":1,"stream":1}','{"in":0.1,"cached":0.01,"out":0.5,"over":{"tokens":100000,"in":0.5,"cached":0.05,"out":2.5}}','https://platform.claude.com/docs/en/about-claude/pricing','2026-12-24','economy'),
('gemini:gemini-4-carbon','gemini','gemini-4-carbon','Gemini 4 Carbon','text','{"tools":1,"vision":1,"stream":1}','{"in":4,"cached":4,"out":20}','https://aistudio.google.com/docs/pricing','2026-12-24','quality'),
('gemini:gemini-4-neon','gemini','gemini-4-neon','Gemini 4 Neon','text','{"tools":1,"vision":1,"stream":1}','{"in":3,"cached":3,"out":15}','https://aistudio.google.com/docs/pricing','2026-12-24','quality'),
('gemini:gemini-4-hydrogen','gemini','gemini-4-hydrogen','Gemini 4 Hydrogen','text','{"tools":1,"vision":1,"stream":1}','{"in":1.5,"cached":1.5,"out":7.5}','https://aistudio.google.com/docs/pricing','2026-12-24','balanced'),
('gemini:gemini-3.8-flash','gemini','gemini-3.8-flash','Gemini 3.8 Flash','text','{"tools":1,"vision":1,"stream":1}','{"in":0.75,"cached":0.75,"out":3.75,"next":{"from":"2027-01-01","in":1.5,"cached":1.5,"out":7.5}}','https://aistudio.google.com/docs/pricing','2026-12-24','balanced'),
('gemini:gemini-3.1-flash-lite','gemini','gemini-3.1-flash-lite','Gemini 3.1 Flash-Lite','text','{"tools":1,"vision":1,"stream":1}','{"in":0.25,"cached":0.25,"out":1.5}','https://aistudio.google.com/docs/pricing','2026-12-24','economy'),
('workers_ai:@cf/zai-org/glm-4.7-flash','workers_ai','@cf/zai-org/glm-4.7-flash','GLM 4.7 Flash (Workers AI)','text','{"tools":1}','{"in":0.06,"cached":0.06,"out":0.4}','https://developers.cloudflare.com/workers-ai/platform/pricing/','2026-12-24','economy'),
('workers_ai:@cf/ibm-granite/granite-4.0-h-micro','workers_ai','@cf/ibm-granite/granite-4.0-h-micro','Granite 4.0 Micro (Workers AI)','text','{"tools":1}','{"in":0.017,"cached":0.017,"out":0.112}','https://developers.cloudflare.com/workers-ai/platform/pricing/','2026-12-24','economy'),
('workers_ai:@cf/meta/llama-3.3-70b-instruct-fp8-fast','workers_ai','@cf/meta/llama-3.3-70b-instruct-fp8-fast','Llama 3.3 70B (Workers AI)','text','{"tools":1}','{"in":0.293,"cached":0.293,"out":2.253}','https://developers.cloudflare.com/workers-ai/platform/pricing/','2026-12-24','balanced'),
('gemini:gemini-nano-banana-3','gemini','gemini-nano-banana-3','Nano Banana 3','image','{"image":1}','{"image":33600}','https://aistudio.google.com/docs/pricing','2026-12-24','balanced'),
('gemini:gemini-3-pro-image','gemini','gemini-3-pro-image','Gemini 3 Pro Image','image','{"image":1}','{"image":134000}','https://aistudio.google.com/docs/pricing','2026-12-24','quality'),
('openai:gpt-image-2.6-flare','openai','gpt-image-2.6-flare','GPT Image 2.6 Flare','image','{"image":1}','{"in":5,"out":30,"image":null}','https://developers.openai.com/api/docs/pricing','2026-12-24','balanced'),
('workers_ai:@cf/black-forest-labs/flux-1-schnell','workers_ai','@cf/black-forest-labs/flux-1-schnell','FLUX.1 schnell (Workers AI)','image','{"image":1}','{"image":634}','https://developers.cloudflare.com/workers-ai/platform/pricing/','2026-12-24','economy'),
('gemini:gemini-omni-1.2-flash','gemini','gemini-omni-1.2-flash','Gemini Omni 1.2 Flash','video','{"video":1,"max_s":15,"min_s":3}','{"second":70000,"in":0,"out":12}','https://aistudio.google.com/docs/pricing','2026-12-24','balanced'),
('gemini:gemini-3.8-flash-lite-tts','gemini','gemini-3.8-flash-lite-tts','Gemini 3.8 Flash-Lite TTS','voice','{"voice":1}','{"in":0.5,"out":6,"next":{"from":"2027-01-01","in":1,"out":12}}','https://aistudio.google.com/docs/pricing','2026-12-24','economy'),
('gemini:gemini-3.8-flash-tts','gemini','gemini-3.8-flash-tts','Gemini 3.8 Flash TTS','voice','{"voice":1}','{"in":0.5,"out":9,"next":{"from":"2027-01-01","in":1,"out":18}}','https://aistudio.google.com/docs/pricing','2026-12-24','balanced');
--> statement-breakpoint
INSERT INTO ai_connections (id,provider,account) VALUES ('openai','openai',''),('anthropic','anthropic',''),('gemini','gemini',''),('workers_ai','workers_ai',''),('brave','brave',''),('instagram_1','instagram','easyswift.ae'),('instagram_2','instagram','easy.swiftae'),('tiktok','tiktok','easyswift.ae');
