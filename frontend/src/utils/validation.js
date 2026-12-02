const EMAIL_REGEX = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

export function validateEmail(rawValue) {
  const email = (rawValue || "").trim().toLowerCase();
  if (!email) {
    return { valid: false, value: email, message: "Email address is required." };
  }
  if (email.length > 254 || email.includes("..")) {
    return {
      valid: false,
      value: email,
      message: "Enter a valid email address without consecutive dots (e.g., name@company.com).",
    };
  }
  const atIndex = email.indexOf("@");
  if (atIndex <= 0 || atIndex > 64) {
    return {
      valid: false,
      value: email,
      message: "Enter a valid email address with a username before @ (e.g., name@company.com).",
    };
  }
  const domain = email.slice(atIndex + 1);
  const labels = domain.split(".");
  if (
    labels.length < 2 ||
    labels[labels.length - 1].length < 2 ||
    labels.some((lbl) => !lbl || lbl.startsWith("-") || lbl.endsWith("-"))
  ) {
    return {
      valid: false,
      value: email,
      message: "Include a valid domain and extension (e.g., name@company.com).",
    };
  }
  if (!EMAIL_REGEX.test(email)) {
    return {
      valid: false,
      value: email,
      message: "Enter a valid email address (e.g., name@company.com).",
    };
  }
  return { valid: true, value: email, message: "" };
}

export function evaluatePasswordStrength(password) {
  const value = password || "";
  const checks = {
    minLength: value.length >= 8,
    upper: /[A-Z]/.test(value),
    lower: /[a-z]/.test(value),
    number: /[0-9]/.test(value),
    symbol: /[^A-Za-z0-9\s]/.test(value),
    noSpaces: !/\s/.test(value),
  };

  const passedCount = [checks.minLength, checks.upper, checks.lower, checks.number, checks.symbol].filter(Boolean).length;
  const isValid = passedCount === 5 && checks.noSpaces && value.length <= 128;

  let score = 0;
  if (value.length > 0) {
    if (passedCount <= 2) score = 1;
    else if (passedCount === 3) score = 2;
    else if (passedCount === 4) score = 3;
    else if (isValid) score = 4;
  }

  const labels = ["", "Weak", "Fair", "Good", "Strong"];
  let message = "";
  if (!value) {
    message = "Password is required.";
  } else if (!checks.noSpaces) {
    message = "Password cannot contain spaces.";
  } else if (!checks.minLength) {
    message = "Use at least 8 characters.";
  } else if (!checks.upper) {
    message = "Add at least one uppercase letter (A-Z).";
  } else if (!checks.lower) {
    message = "Add at least one lowercase letter (a-z).";
  } else if (!checks.number) {
    message = "Add at least one number (0-9).";
  } else if (!checks.symbol) {
    message = "Add at least one special character (e.g., !@#$%).";
  }

  return {
    isValid,
    score,
    label: labels[score],
    checks,
    message,
  };
}
