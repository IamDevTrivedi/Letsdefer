import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/integration/**/*.test.ts"],
    env: {
      DYNAMODB_ENDPOINT: "http://localhost:8000",
      AWS_ACCESS_KEY_ID: "dummy",
      AWS_SECRET_ACCESS_KEY: "dummy",
      AWS_REGION: "ap-south-1",
    },
  },
});
