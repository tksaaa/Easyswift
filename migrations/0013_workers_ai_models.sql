-- Tried on 25 December 2026 with invented figures and an Arabic question that needs a tool. The first two reported every figure correctly.
INSERT INTO ai_models (id,provider,model,label,kind,caps,price,price_source,price_checked_on,tier) VALUES
('workers_ai:@cf/deepseek-ai/deepseek-v4.1-flash-1214','workers_ai','@cf/deepseek-ai/deepseek-v4.1-flash-1214','DeepSeek V4.1 Flash (Workers AI)','text','{"tools":1}','{"in":0.3,"cached":0.006,"out":1.2}','https://developers.cloudflare.com/workers-ai/platform/pricing/','2026-12-25','balanced'),
('workers_ai:@cf/openai/gpt-oss-120b','workers_ai','@cf/openai/gpt-oss-120b','GPT-OSS 120B (Workers AI)','text','{"tools":1}','{"in":0.35,"cached":0.35,"out":0.75}','https://developers.cloudflare.com/workers-ai/platform/pricing/','2026-12-25','economy');
--> statement-breakpoint
-- These misread the figures or never answered in the same trial. The owner can switch them on again.
UPDATE ai_models SET enabled=0 WHERE id IN ('workers_ai:@cf/zai-org/glm-4.7-flash','workers_ai:@cf/ibm-granite/granite-4.0-h-micro','workers_ai:@cf/meta/llama-3.3-70b-instruct-fp8-fast');
