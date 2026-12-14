# SVC Tech AI Buildathon: PS02 AI Business Growth & Marketing Automation Platform

## What judges see (optimize for these)
- Documentation PDF/DOCX (max 10 MB) with 12 sections: Overview, Problem, Solution, Architecture, Tech & Tools, Methodology, AI/ML Model, Dataset, API Integrations, Screenshots, Challenges, Future Enhancements
- Up to 8 screenshots (PNG/JPG, 5 MB each)
- Public GitHub repo

## Must-have features (each needs a real, working screen)
Lead Management, AI Lead Scoring, Follow-up Assistant, Content Marketing Assistant, Social Media Planner, Campaign Generator, Analytics Dashboard. Plus a Growth Copilot agent as the wow feature.
All connected in one loop: lead → score → follow-up → campaign → content → calendar → dashboard.

## Stack
Next.js + TypeScript + Tailwind + shadcn/ui, Supabase, Python FastAPI ML service (scikit-learn/XGBoost + SHAP), free-tier LLM behind a provider abstraction, Vercel deploy.

## Rules
- Before starting work, read docs/PROGRESS.md. After each phase, update it (done / in progress / next / known bugs) and commit.
- Never commit secrets. Only .env.example goes in git.
- Ask me before creating any cloud resource or anything that could cost money.
- No invented metrics. Every model number comes from real runs saved in ml/reports/.
- Demo business is IMPOSTER (custom poster printing). Label seed data as demo data.
- If time is short, cut depth, not features.

