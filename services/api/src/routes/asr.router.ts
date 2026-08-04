import express from "express";
import * as engineController from "@/controllers/engine.controller";

const router = express.Router();

// Code-switch ASR proxies. Public, like the Naija triage routes — the demo's
// model-picker and side-by-side "compare models" panel call these.
router.get("/providers", engineController.asrProviders);
router.post("/compare", engineController.asrCompare);

export default router;
