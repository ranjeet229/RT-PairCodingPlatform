import mongoose, { Schema, Document } from "mongoose";

export interface ICursorPosition {
  line: number;
  column: number;
  /** Optional selection end for multi-line highlights */
  anchorLine?: number;
  anchorColumn?: number;
  headLine?: number;
  headColumn?: number;
}

export interface IUser extends Document {
  socketId: string;
  username: string;
  roomId: string;
  cursorPosition?: ICursorPosition;
  /** Stable client id used with Yjs awareness (string form) */
  clientId: string;
  updatedAt: Date;
  createdAt: Date;
}

const CursorSchema = new Schema<ICursorPosition>(
  {
    line: { type: Number, default: 0 },
    column: { type: Number, default: 0 },
    anchorLine: Number,
    anchorColumn: Number,
    headLine: Number,
    headColumn: Number,
  },
  { _id: false }
);

const UserSchema = new Schema<IUser>(
  {
    socketId: { type: String, required: true, index: true },
    username: { type: String, required: true },
    roomId: { type: String, required: true, index: true },
    clientId: { type: String, required: true },
    cursorPosition: { type: CursorSchema, required: false },
  },
  { timestamps: true }
);

UserSchema.index({ roomId: 1, socketId: 1 });

export const User = mongoose.model<IUser>("User", UserSchema);
