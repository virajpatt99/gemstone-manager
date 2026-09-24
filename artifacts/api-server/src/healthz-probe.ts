import express from "express";
import healthRouter from "./routes/health";

const port = Number(process.env["HEALTHZ_PROBE_PORT"] || "58993");
const app = express();
app.use("/api", healthRouter);

app.listen(port, () => {
  console.log("HEALTHZ_PROBE_READY");
});
