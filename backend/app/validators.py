import re

EMAIL_REGEX = re.compile(r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$")


def validate_email_address(value: str) -> str:
    email = value.strip().lower()
    if not email or len(email) > 254 or ".." in email:
        raise ValueError("Enter a valid email address (for example, name@company.com).")
    local, _, domain = email.partition("@")
    if not local or not domain or len(local) > 64:
        raise ValueError("Enter a valid email address (for example, name@company.com).")
    labels = domain.split(".")
    if len(labels) < 2 or len(labels[-1]) < 2 or any(not lbl or lbl.startswith("-") or lbl.endswith("-") for lbl in labels):
        raise ValueError("Email must include a valid domain name (for example, name@company.com).")
    if not EMAIL_REGEX.match(email):
        raise ValueError("Enter a valid email address (for example, name@company.com).")
    return email


def validate_strong_password(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(value) > 128:
        raise ValueError("Password cannot exceed 128 characters.")
    if not any(ch.isupper() for ch in value):
        raise ValueError("Password must include at least one uppercase letter.")
    if not any(ch.islower() for ch in value):
        raise ValueError("Password must include at least one lowercase letter.")
    if not any(ch.isdigit() for ch in value):
        raise ValueError("Password must include at least one number.")
    if not any(not ch.isalnum() and not ch.isspace() for ch in value):
        raise ValueError("Password must include at least one special character (for example, !@#$%).")
    if any(ch.isspace() for ch in value):
        raise ValueError("Password cannot contain spaces.")
    return value
