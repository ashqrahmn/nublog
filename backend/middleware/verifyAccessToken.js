import jwt from "jsonwebtoken";

export default function verifyAccessToken(req, res, next) {
  const authHeader = req.headers["authorization"];
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res
      .status(401)
      .json({ success: false, msg: "Missing Authorization header" });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res
      .status(401)
      .json({ success: false, msg: "Missing Access Token" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.purpose !== "access" || !decoded.adminId) {
      return res
        .status(401)
        .json({ success: false, msg: "Invalid access token" });
    }
    req.adminId = decoded.adminId;
    next();
  } catch (error) {
    return res
      .status(401)
      .json({ success: false, msg: "Invalid or expired access token" });
  }
}