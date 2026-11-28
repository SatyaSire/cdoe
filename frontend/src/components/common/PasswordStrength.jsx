import React from "react";

export function scorePassword(pw = "") {
  const checks = {
    length: pw.length >= 8,
    lower: /[a-z]/.test(pw),
    upper: /[A-Z]/.test(pw),
    number: /\d/.test(pw),
    symbol: /[^A-Za-z0-9]/.test(pw),
  };
  const passed = Object.values(checks).filter(Boolean).length;
  return { checks, passed };
}

export function isPasswordValid(pw = "") {
  const { checks } = scorePassword(pw);
  const typeCount = [checks.lower, checks.upper, checks.number, checks.symbol].filter(Boolean).length;
  return checks.length && typeCount >= 3;
}

const LEVELS = [
  { label: "Very weak", color: "#d1657a", bars: 1 },
  { label: "Weak", color: "#d98b3a", bars: 2 },
  { label: "Fair", color: "#C99A35", bars: 3 },
  { label: "Strong", color: "#4778AD", bars: 4 },
  { label: "Excellent", color: "#2f7d5b", bars: 5 },
];

export function PasswordStrength({ password = "" }) {
  const { passed } = scorePassword(password);
  if (!password) return null;
  const level = LEVELS[Math.max(0, passed - 1)] || LEVELS[0];
  return (
    <div className="mt-2" data-testid="password-strength">
      <div className="flex gap-1.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-1.5 flex-1 rounded-full transition-colors"
            style={{ backgroundColor: i < level.bars ? level.color : "#D6E1EE" }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex items-center justify-between text-xs">
        <span className="text-[#4778AD]">Password strength</span>
        <span className="font-medium" style={{ color: level.color }} data-testid="password-strength-label">
          {level.label}
        </span>
      </div>
    </div>
  );
}
