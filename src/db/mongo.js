import { MongoClient } from "mongodb";
import { config } from "../config.js";

export const mongoClient = new MongoClient(config.mongoUrl);
export const mongoDb = mongoClient.db("vypujcky");