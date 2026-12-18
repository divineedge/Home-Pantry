import { Router, type IRouter } from "express";
import { db, uploadsTable } from "@workspace/db";
import {
  RequestUploadUrlBody,
  RequestUploadUrlResponse,
} from "@workspace/api-zod";
import { ctx } from "../middlewares/auth";
import { storage } from "../lib/recipes";

const router: IRouter = Router();

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

// Signed-in users get a short-lived URL to upload one image directly to
// object storage. The returned objectPath is recorded against the user so it
// can later be attached only to that user's recipes.
router.post("/storage/uploads/request-url", async (req, res): Promise<void> => {
  const c = ctx(req);
  const parsed = RequestUploadUrlBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Missing or invalid required fields" });
    return;
  }
  const { size, contentType } = parsed.data;
  if (!contentType.startsWith("image/")) {
    res.status(400).json({ error: "Only image uploads are allowed" });
    return;
  }
  if (size <= 0 || size > MAX_PHOTO_BYTES) {
    res.status(400).json({ error: "Photos must be 10 MB or smaller" });
    return;
  }
  try {
    const uploadURL = await storage.getObjectEntityUploadURL();
    const objectPath = storage.normalizeObjectEntityPath(uploadURL);
    await db
      .insert(uploadsTable)
      .values({ objectPath, userId: c.userId, contentType });
    res.json(RequestUploadUrlResponse.parse({ uploadURL, objectPath }));
  } catch (err) {
    req.log.error({ err }, "Error generating upload URL");
    res.status(500).json({ error: "Failed to generate upload URL" });
  }
});

export default router;
