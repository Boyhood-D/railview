// Count decoded bytes even when the server compresses or streams the answer.
export async function limitedJSON(response,limit){
  let size=0;
  const bounded=response.body.pipeThrough(new TransformStream({
    transform(chunk,controller){
      size+=chunk.byteLength;
      if(size>limit)throw Error('Answer too large');
      controller.enqueue(chunk);
    }
  }));
  return new Response(bounded).json();
}
