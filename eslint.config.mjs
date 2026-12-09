import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import { dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const eslintConfig = [...nextCoreWebVitals, ...nextTypescript, {
  rules: {
    // TypeScript rules
    "@typescript-eslint/no-explicit-any": "off",
    "@typescript-eslint/no-unused-vars": "off",
    "@typescript-eslint/no-non-null-assertion": "off",
    "@typescript-eslint/ban-ts-comment": "off",
    "@typescript-eslint/prefer-as-const": "off",
    "@typescript-eslint/no-unused-disable-directive": "off",
    
    // React rules
    "react-hooks/exhaustive-deps": "off",
    "react-hooks/purity": "off",
    // قوانین جدید eslint-config-next 16.4 — الگوهای جاافتاده‌ی کد فعلی را
    // علامت می‌زنند (fetch-on-mount و…) و رفتار اجرایی مشکلی ندارند؛
    // برای حفظ استایل کد موجود خاموش می‌شوند.
    "react-hooks/set-state-in-effect": "off",
    "react-hooks/static-components": "off",
    "react/no-unescaped-entities": "off",
    "react/display-name": "off",
    "react/prop-types": "off",
    "react-compiler/react-compiler": "off",
    
    // Next.js rules
    "@next/next/no-img-element": "off",
    "@next/next/no-html-link-for-pages": "off",
    
    // General JavaScript rules
    "prefer-const": "off",
    "no-unused-vars": "off",
    "no-console": "off",
    "no-debugger": "off",
    "no-empty": "off",
    "no-irregular-whitespace": "off",
    "no-case-declarations": "off",
    "no-fallthrough": "off",
    "no-mixed-spaces-and-tabs": "off",
    "no-redeclare": "off",
    "no-undef": "off",
    "no-unreachable": "off",
    "no-useless-escape": "off",
  },
}, {
  // «scripts/تست‌های سندباکس» — اسکریپت‌های کمکی Node (CommonJS) خارج از
  // بسته‌ی Next؛ require در آنها مجاز است.
  ignores: ["node_modules/**", ".next/**", ".next-prod/**", "out/**", "build/**", "next-env.d.ts", "examples/**", "skills", "tmp-scripts/**", "tests/*.cjs"]
}];

export default eslintConfig;
