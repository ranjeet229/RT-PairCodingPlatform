import mongoose, { Schema, Document } from "mongoose";

/** Embedded user snapshot stored on the room document */
export interface IRoomUser {
  clientId: string;
  username: string;
  joinedAt: Date;
}

export interface IRoom extends Document {
  roomId: string;
  users: IRoomUser[];
  /** Serialized Yjs document state for persistence across server restarts */
  yjsState?: Buffer;
  createdAt: Date;
  updatedAt: Date;
}

const RoomUserSchema = new Schema<IRoomUser>(
  {
    clientId: { type: String, required: true },
    username: { type: String, required: true },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const RoomSchema = new Schema<IRoom>(
  {
    roomId: { type: String, required: true, unique: true, index: true },
    users: { type: [RoomUserSchema], default: [] },
    yjsState: { type: Buffer, required: false },
  },
  { timestamps: true }
);

export const Room = mongoose.model<IRoom>("Room", RoomSchema);
