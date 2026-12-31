import { expect, it } from "vitest";
import { farmerLogin } from "./farmer-phone";
it.each(["0555 000 000", "996555000000", "+996 (555) 00-00-00", "555000000"])(
  "one identity for %s",
  (phone) => expect(farmerLogin(phone)).toBe("996555000000@phone.invalid"),
);
it.each([
  "",
  "example@phone.invalid",
  "+7 9000000000",
  "000",
  "++996555000000",
])("rejects %s", (phone) => expect(farmerLogin(phone)).toBeNull());
