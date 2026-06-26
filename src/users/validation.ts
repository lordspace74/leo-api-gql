import { z } from "zod";

const name = z.string().min(1, "Name is required").max(255);
const email = z.email("Must be a valid email address");
const password = z.string().min(8, "Password must be at least 8 characters").max(255);
const role = z.enum(["USER", "ADMIN"]);

export const registerSchema = z.object({
  name,
  email,
  password,
  role: role.optional(),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Password is required"),
});

export const updateMeSchema = z
  .object({
    name: name.optional(),
    email: email.optional(),
    password: password.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: "No fields to update" });

export const updateUserSchema = z
  .object({
    name: name.optional(),
    email: email.optional(),
    password: password.optional(),
    role: role.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: "No fields to update" });
