import { validator } from "hono/validator";
import type { z } from "zod";

/** Validates a JSON body against a zod schema, answering 400 with the first issue when it does not match. */
export const validateJson = <T extends z.ZodType>(schema: T) =>
	validator("json", (value, c) => {
		const parsed = schema.safeParse(value);
		if (!parsed.success) {
			const issue = parsed.error.issues[0];
			return c.json(
				{
					error: "invalid_request",
					message: `${issue?.path.join(".") || "body"}: ${issue?.message}`,
				},
				400,
			);
		}
		return parsed.data as z.infer<T>;
	});
