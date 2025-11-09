import React, { useState } from "react";
import axios from "axios";

const API_BASE = "http://localhost:5000/api/notes"; 
// change this to your audit/error backend route

const Notes = () => {
  const [text, setText] = useState("");
  const [id, setId] = useState("");
  const [response, setResponse] = useState(null);

  // Generic request sender
  const sendRequest = async (method, endpoint = "", body = {}) => {
    try {
      const res = await axios({
        method,
        url: `${API_BASE}${endpoint}`,
        data: body,
      });
      setResponse(res.data);
    } catch (error) {
      setResponse(error.response?.data || "Server Error");
    }
  };

  return (
    <div className="p-10 bg-pink-100 min-h-screen flex flex-col items-center">
      <h1 className="text-4xl font-bold text-pink-600">API Error Test Panel 🍥</h1>

      {/* Note Text */}
      <textarea
        className="mt-6 w-96 p-3 rounded-xl bg-white shadow"
        placeholder="Note message (Request Body)"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />

      {/* ID Input */}
      <input
        type="text"
        className="mt-3 w-96 p-3 rounded-xl bg-white shadow"
        placeholder="Note ID (for GET / PATCH / DELETE)"
        value={id}
        onChange={(e) => setId(e.target.value)}
      />

      {/* Buttons Section */}
      <div className="mt-6 grid grid-cols-2 gap-3 w-96">

        <button className="bg-green-600 text-white p-3 rounded" 
          onClick={() => sendRequest("post", "", { text })}>
          POST (Create)
        </button>

        <button className="bg-blue-600 text-white p-3 rounded"
          onClick={() => sendRequest("get")}>
          GET All
        </button>

        <button className="bg-blue-800 text-white p-3 rounded"
          onClick={() => sendRequest("get", `/${id}`)}>
          GET by ID
        </button>

        <button className="bg-yellow-600 text-white p-3 rounded"
          onClick={() => sendRequest("put", `/${id}`, { text })}>
          PUT (Update Entire)
        </button>

        <button className="bg-yellow-800 text-white p-3 rounded"
          onClick={() => sendRequest("patch", `/${id}`, { text })}>
          PATCH (Partial Update)
        </button>

        <button className="bg-red-600 text-white p-3 rounded"
          onClick={() => sendRequest("delete", `/${id}`)}>
          DELETE
        </button>
      </div>

      {/* Error Trigger Dropdown */}
      <div className="mt-6 w-96">
        <select
          className="w-full p-3 bg-white rounded shadow"
          onChange={(e) => sendRequest("get", `/trigger/${e.target.value}`)}
        >
          <option>Trigger Express Error Status →</option>
          <option value="400">400 Bad Request</option>
          <option value="401">401 Unauthorized</option>
          <option value="403">403 Forbidden</option>
          <option value="404">404 Not Found</option>
          <option value="409">409 Conflict</option>
          <option value="500">500 Internal Server Error</option>
          <option value="503">503 Service Unavailable</option>
        </select>
      </div>

      {/* Response */}
      <div className="mt-8 bg-white p-4 rounded-xl w-96 shadow">
        <h3 className="font-bold text-pink-600">Server Response:</h3>
        <pre className="text-sm text-gray-800 mt-2 whitespace-pre-wrap">
          {JSON.stringify(response, null, 2)}
        </pre>
      </div>
    </div>
  );
};

export default Notes;
