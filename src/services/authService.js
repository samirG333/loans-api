import { signToken } from "../auth/jwt.js";
import { verifyPassword } from "../auth/password.js";
import { UnauthorizedError } from "../errors.js";

export function createAuthService({ userRepository, jwtSecret, jwtExpiresInSeconds = 900 }) {
  return {
    async login({ username, password }) {
      const user = await userRepository.findByUsername(username);
      if (!user || !(await verifyPassword(password, user.passwordHash))) {
        throw new UnauthorizedError("Invalid username or password");
      }

      const publicUser = {
        id: user.id,
        displayName: user.displayName,
        role: user.role,
      };

      const accessToken = signToken(
        {
          sub: user.id,
          displayName: user.displayName,
          role: user.role,
        },
        {
          secret: jwtSecret,
          expiresInSeconds: jwtExpiresInSeconds,
        },
      );

      return {
        accessToken,
        tokenType: "Bearer",
        expiresIn: jwtExpiresInSeconds,
        user: publicUser,
      };
    },

    async getCurrentUser(userId) {
      const user = await userRepository.findById(userId);
      if (!user) {
        throw new UnauthorizedError("User not found");
      }
      return {
        id: user.id,
        displayName: user.displayName,
        role: user.role,
      };
    },
  };
}
