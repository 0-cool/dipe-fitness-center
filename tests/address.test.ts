import { expect, it } from "vitest";
import { connectionOptions } from "@/server/db/address.mjs";

it("encrypts every connection that leaves the computer", () => {
  const neon = connectionOptions("postgresql://dipe:cl%40ve@ep-x-pooler.us-east-1.aws.neon.tech/gym?sslmode=require&channel_binding=require");
  expect(neon).toEqual({ connectionString: "postgresql://dipe:cl%40ve@ep-x-pooler.us-east-1.aws.neon.tech/gym?sslmode=verify-full&channel_binding=require" });
  expect(connectionOptions("postgres://a:b@aws-0.pooler.supabase.com:6543/postgres").ssl).toEqual({ rejectUnauthorized: false });
  expect(connectionOptions("postgres://a:b@127.0.0.1:5432/gym").ssl).toBeUndefined();
  expect(connectionOptions("postgres://a:b@base.com/gym?sslmode=disable")).toEqual({ connectionString: "postgres://a:b@base.com/gym?sslmode=disable" });
  expect(() => connectionOptions("no es una dirección")).toThrow();
});
