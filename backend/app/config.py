import os
from dataclasses import dataclass
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Settings:
    database_path: str
    jwt_secret_key: str
    access_token_expire_minutes: int
    cors_origins: list[str]
    default_employer_name: str
    default_employer_email: str
    default_employer_password: str
    default_hr_name: str
    default_hr_email: str
    default_hr_password: str


def get_settings() -> Settings:
    raw_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173")
    cors_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]
    return Settings(
        database_path=os.getenv("DATABASE_PATH", str(BASE_DIR / "data" / "virtualhr.db")),
        jwt_secret_key=os.getenv("JWT_SECRET_KEY", "dev-only-change-in-production-virtualhr-key"),
        access_token_expire_minutes=int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "480")),
        cors_origins=cors_origins,
        default_employer_name=os.getenv("DEFAULT_EMPLOYER_NAME", "Alex Morgan"),
        default_employer_email=os.getenv("DEFAULT_EMPLOYER_EMAIL", "employer@virtualhr.io").strip().lower(),
        default_employer_password=os.getenv("DEFAULT_EMPLOYER_PASSWORD", "Employer@123"),
        default_hr_name=os.getenv("DEFAULT_HR_NAME", "Maya Patel"),
        default_hr_email=os.getenv("DEFAULT_HR_EMAIL", "hr@virtualhr.io").strip().lower(),
        default_hr_password=os.getenv("DEFAULT_HR_PASSWORD", "VirtualHR@123"),
    )
